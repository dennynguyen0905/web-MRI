package com.vrris.pacs.rule;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Dựng cây khoa lâm sàng (Khoa → Buồng → Giường) cho thanh bên trái worklist, kèm số giường, số giường
 * đang có người và số ca chụp ở từng nút. Java thuần, không phụ thuộc Spring/Hibernate (luật L5).
 *
 * <p>Một ca được tính vào một nút theo ĐÚNG điều kiện mà bộ lọc vị trí của worklist dùng
 * ({@code StudyDaoImpl.locationPredicate}), để bấm vào nút nào thì bảng ra đúng số ca ghi cạnh nút đó:
 * <ul>
 *   <li>Giường: phiếu ghi giường này, HOẶC bệnh nhân đang nằm giường này (lượt xếp giường còn mở).</li>
 *   <li>Buồng: phiếu ghi buồng này, HOẶC bệnh nhân đang nằm một giường của buồng này.</li>
 *   <li>Khoa: phiếu do khoa này chỉ định, HOẶC bệnh nhân đang nằm một buồng của khoa này.</li>
 * </ul>
 * Vị trí ghi trên phiếu là nơi bệnh nhân nằm LÚC chỉ định; lượt xếp giường còn mở là nơi đang nằm BÂY
 * GIỜ (bệnh nhân có thể đã chuyển giường, {@code doc/17-quan-ly-buong-giuong.md}) — cần cả hai.
 */
public final class WardTreeRule {

    private WardTreeRule() {
    }

    /** Khoa lâm sàng. */
    public record WardInput(long id, String code, String name) {
    }

    /** Buồng đang dùng. */
    public record RoomInput(long id, String code, int floorNo, long departmentId, boolean full) {
    }

    /** Giường đang dùng. */
    public record BedInput(long id, long roomId, String code, int bedNo, boolean occupied) {
    }

    /** Vị trí của một ca chụp: bệnh nhân, khoa chỉ định, buồng và giường ghi trên phiếu (có thể null). */
    public record StudyLocation(Long patientId, Long orderingDepartmentId, String room, String bed) {
    }

    /** Nút giường. */
    public record BedNode(long id, String code, int bedNo, boolean occupied, long studyCount) {
    }

    /** Nút buồng. */
    public record RoomNode(long id, String code, int floorNo, boolean full, int bedCount, int occupiedBedCount,
                           long studyCount, List<BedNode> beds) {
    }

    /** Nút khoa. */
    public record WardNode(long id, String code, String name, int roomCount, int bedCount, int occupiedBedCount,
                           long studyCount, List<RoomNode> rooms) {
    }

    /**
     * Dựng cây.
     *
     * @param wards               các khoa lâm sàng, theo thứ tự hiển thị
     * @param rooms               buồng đang dùng (mọi khoa), theo thứ tự hiển thị
     * @param beds                giường đang dùng (mọi buồng), theo thứ tự hiển thị
     * @param currentBedByPatient bệnh nhân → giường đang nằm (lượt xếp giường còn mở)
     * @param studies             vị trí của các ca khớp bộ lọc worklist (chưa lọc vị trí)
     */
    public static List<WardNode> build(List<WardInput> wards, List<RoomInput> rooms, List<BedInput> beds,
                                       Map<Long, Long> currentBedByPatient, List<StudyLocation> studies) {
        Map<Long, RoomInput> roomById = new HashMap<>();
        rooms.forEach(r -> roomById.put(r.id(), r));
        Map<Long, BedInput> bedById = new HashMap<>();
        beds.forEach(b -> bedById.put(b.id(), b));

        List<WardNode> result = new ArrayList<>();
        for (WardInput ward : wards) {
            List<RoomNode> roomNodes = new ArrayList<>();
            int wardBeds = 0;
            int wardOccupied = 0;
            for (RoomInput room : rooms) {
                if (room.departmentId() != ward.id()) {
                    continue;
                }
                List<BedNode> bedNodes = new ArrayList<>();
                int occupied = 0;
                for (BedInput bed : beds) {
                    if (bed.roomId() != room.id()) {
                        continue;
                    }
                    if (bed.occupied()) {
                        occupied++;
                    }
                    long count = studies.stream()
                            .filter(s -> Objects.equals(s.bed(), bed.code())
                                    || Objects.equals(currentBedId(s, currentBedByPatient), bed.id()))
                            .count();
                    bedNodes.add(new BedNode(bed.id(), bed.code(), bed.bedNo(), bed.occupied(), count));
                }
                long roomCount = studies.stream()
                        .filter(s -> Objects.equals(s.room(), room.code())
                                || currentRoomId(s, currentBedByPatient, bedById) == room.id())
                        .count();
                roomNodes.add(new RoomNode(room.id(), room.code(), room.floorNo(), room.full(), bedNodes.size(),
                        occupied, roomCount, List.copyOf(bedNodes)));
                wardBeds += bedNodes.size();
                wardOccupied += occupied;
            }
            long wardCount = studies.stream()
                    .filter(s -> Objects.equals(s.orderingDepartmentId(), ward.id())
                            || currentDepartmentId(s, currentBedByPatient, bedById, roomById) == ward.id())
                    .count();
            result.add(new WardNode(ward.id(), ward.code(), ward.name(), roomNodes.size(), wardBeds, wardOccupied,
                    wardCount, List.copyOf(roomNodes)));
        }
        return List.copyOf(result);
    }

    /** Giường bệnh nhân của ca đang nằm, null nếu không nằm giường nào hoặc không rõ bệnh nhân. */
    private static Long currentBedId(StudyLocation s, Map<Long, Long> currentBedByPatient) {
        return s.patientId() == null ? null : currentBedByPatient.get(s.patientId());
    }

    /** Buồng bệnh nhân của ca đang nằm, -1 nếu không nằm giường nào (đã biết). */
    private static long currentRoomId(StudyLocation s, Map<Long, Long> currentBedByPatient,
                                      Map<Long, BedInput> bedById) {
        Long bedId = currentBedId(s, currentBedByPatient);
        BedInput bed = bedId == null ? null : bedById.get(bedId);
        return bed == null ? -1 : bed.roomId();
    }

    /** Khoa của buồng bệnh nhân đang nằm, -1 nếu không biết. */
    private static long currentDepartmentId(StudyLocation s, Map<Long, Long> currentBedByPatient,
                                            Map<Long, BedInput> bedById, Map<Long, RoomInput> roomById) {
        RoomInput room = roomById.get(currentRoomId(s, currentBedByPatient, bedById));
        return room == null ? -1 : room.departmentId();
    }
}
