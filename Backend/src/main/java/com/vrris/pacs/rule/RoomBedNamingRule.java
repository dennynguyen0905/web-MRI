package com.vrris.pacs.rule;

import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Quy tắc đặt mã buồng và mã giường — một nguồn duy nhất ở phía Java, khớp ràng buộc CHECK của CSDL.
 *
 * <ul>
 *   <li>Buồng = số tầng + số phòng viết đủ 2 chữ số: tầng 1 phòng 3 -&gt; {@code 103},
 *       tầng 1 phòng 10 -&gt; {@code 110}, tầng 11 phòng 3 -&gt; {@code 1103}. Phòng từ 01 đến 99.</li>
 *   <li>Giường = mã buồng + dấu chấm + số giường: giường 2 của buồng 103 -&gt; {@code 103.2},
 *       giường 10 -&gt; {@code 103.10}.</li>
 * </ul>
 * Viết đủ 2 chữ số cho số phòng để {@code 111} không thể vừa là tầng 1 phòng 11 vừa là tầng 11 phòng 1.
 */
public final class RoomBedNamingRule {

    public static final int MAX_ROOM_NO = 99;

    private static final Pattern ROOM_CODE = Pattern.compile("^[1-9][0-9]*(?:0[1-9]|[1-9][0-9])$");
    private static final Pattern BED_CODE = Pattern.compile("^([1-9][0-9]*(?:0[1-9]|[1-9][0-9]))[.]([1-9][0-9]*)$");

    private RoomBedNamingRule() {
    }

    /** Mã buồng đúng quy tắc: không khoảng trắng, không số 0 ở đầu, hai chữ số cuối là số phòng 01..99. */
    public static boolean isValidRoomCode(String code) {
        return code != null && ROOM_CODE.matcher(code).matches();
    }

    /** Mã giường đúng quy tắc "mã buồng.số giường". */
    public static boolean isValidBedCode(String code) {
        return code != null && BED_CODE.matcher(code).matches();
    }

    /** Dựng mã buồng từ số tầng và số phòng: {@code roomCode(1, 3)} = "103". */
    public static String roomCode(int floorNo, int roomNo) {
        if (floorNo < 1) {
            throw new IllegalArgumentException("So tang phai >= 1: " + floorNo);
        }
        if (roomNo < 1 || roomNo > MAX_ROOM_NO) {
            throw new IllegalArgumentException("So phong phai tu 1 den " + MAX_ROOM_NO + ": " + roomNo);
        }
        return floorNo + String.format("%02d", roomNo);
    }

    /** Dựng mã giường từ mã buồng hợp lệ và số giường: {@code bedCode("103", 2)} = "103.2". */
    public static String bedCode(String roomCode, int bedNo) {
        if (!isValidRoomCode(roomCode)) {
            throw new IllegalArgumentException("Ma buong khong hop le: " + roomCode);
        }
        if (bedNo < 1) {
            throw new IllegalArgumentException("So giuong phai >= 1: " + bedNo);
        }
        return roomCode + "." + bedNo;
    }

    /** Số tầng suy ra từ mã buồng: "103" -&gt; 1, "1103" -&gt; 11. */
    public static int floorOf(String roomCode) {
        if (!isValidRoomCode(roomCode)) {
            throw new IllegalArgumentException("Ma buong khong hop le: " + roomCode);
        }
        return Integer.parseInt(roomCode.substring(0, roomCode.length() - 2));
    }

    /** Mã buồng chứa giường: "103.2" -&gt; "103"; rỗng nếu mã giường sai quy tắc. */
    public static Optional<String> roomCodeOfBed(String bedCode) {
        if (bedCode == null) {
            return Optional.empty();
        }
        Matcher m = BED_CODE.matcher(bedCode);
        return m.matches() ? Optional.of(m.group(1)) : Optional.empty();
    }

    /** Số giường trong mã giường: "103.10" -&gt; 10; rỗng nếu mã sai quy tắc. */
    public static Optional<Integer> bedNoOf(String bedCode) {
        if (bedCode == null) {
            return Optional.empty();
        }
        Matcher m = BED_CODE.matcher(bedCode);
        return m.matches() ? Optional.of(Integer.parseInt(m.group(2))) : Optional.empty();
    }

    /** Giường có thuộc đúng buồng không — so khớp theo mã, cả hai mã phải đúng quy tắc. */
    public static boolean bedBelongsToRoom(String bedCode, String roomCode) {
        return isValidRoomCode(roomCode) && roomCodeOfBed(bedCode).filter(roomCode::equals).isPresent();
    }
}
