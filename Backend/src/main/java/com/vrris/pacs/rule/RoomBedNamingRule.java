package com.vrris.pacs.rule;

import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Quy tac dat ma buong / giuong (doc/17-quan-ly-buong-giuong.md muc 2) - mot nguon duy nhat o phia
 * Java, khop cac rang buoc CHECK trong database/migrations/V11__room_bed_catalog.sql.
 *
 * <ul>
 *   <li>Buong = {@code <so tang><so phong viet du 2 chu so>}: tang 1 phong 3 -&gt; {@code 103}, tang 1
 *       phong 10 -&gt; {@code 110}, tang 11 phong 3 -&gt; {@code 1103}. Phong 01..99.</li>
 *   <li>Giuong = {@code <ma buong>.<so giuong>}: giuong 2 buong 103 -&gt; {@code 103.2}, giuong 10 -&gt;
 *       {@code 103.10}.</li>
 * </ul>
 * Viet du 2 chu so cho so phong de {@code 111} khong the vua la tang 1 phong 11 vua la tang 11 phong 1.
 *
 * Thuan Java (luat L5): khong import Spring/Hibernate/model/dao/service.
 */
public final class RoomBedNamingRule {

    public static final int MAX_ROOM_NO = 99;

    private static final Pattern ROOM_CODE = Pattern.compile("^[1-9][0-9]*(?:0[1-9]|[1-9][0-9])$");
    private static final Pattern BED_CODE = Pattern.compile("^([1-9][0-9]*(?:0[1-9]|[1-9][0-9]))[.]([1-9][0-9]*)$");

    private RoomBedNamingRule() {
    }

    /** Ma buong dung quy tac (khong khoang trang, khong so 0 dau, 2 chu so cuoi la so phong 01..99). */
    public static boolean isValidRoomCode(String code) {
        return code != null && ROOM_CODE.matcher(code).matches();
    }

    /** Ma giuong dung quy tac {@code <ma buong>.<so giuong>}. */
    public static boolean isValidBedCode(String code) {
        return code != null && BED_CODE.matcher(code).matches();
    }

    /** Dung ma buong tu so tang (&gt;= 1) va so phong (1..99): {@code roomCode(1, 3)} = "103". */
    public static String roomCode(int floorNo, int roomNo) {
        if (floorNo < 1) {
            throw new IllegalArgumentException("So tang phai >= 1: " + floorNo);
        }
        if (roomNo < 1 || roomNo > MAX_ROOM_NO) {
            throw new IllegalArgumentException("So phong phai tu 1 den " + MAX_ROOM_NO + ": " + roomNo);
        }
        return floorNo + String.format("%02d", roomNo);
    }

    /** Dung ma giuong tu ma buong da hop le va so giuong (&gt;= 1): {@code bedCode("103", 2)} = "103.2". */
    public static String bedCode(String roomCode, int bedNo) {
        if (!isValidRoomCode(roomCode)) {
            throw new IllegalArgumentException("Ma buong khong hop le: " + roomCode);
        }
        if (bedNo < 1) {
            throw new IllegalArgumentException("So giuong phai >= 1: " + bedNo);
        }
        return roomCode + "." + bedNo;
    }

    /** So tang suy ra tu ma buong: "103" -&gt; 1, "1103" -&gt; 11. */
    public static int floorOf(String roomCode) {
        if (!isValidRoomCode(roomCode)) {
            throw new IllegalArgumentException("Ma buong khong hop le: " + roomCode);
        }
        return Integer.parseInt(roomCode.substring(0, roomCode.length() - 2));
    }

    /** Ma buong chua giuong: "103.2" -&gt; "103"; rong khi ma giuong sai quy tac. */
    public static Optional<String> roomCodeOfBed(String bedCode) {
        if (bedCode == null) {
            return Optional.empty();
        }
        Matcher m = BED_CODE.matcher(bedCode);
        return m.matches() ? Optional.of(m.group(1)) : Optional.empty();
    }

    /** So giuong trong ma giuong: "103.10" -&gt; 10; rong khi ma sai quy tac. */
    public static Optional<Integer> bedNoOf(String bedCode) {
        if (bedCode == null) {
            return Optional.empty();
        }
        Matcher m = BED_CODE.matcher(bedCode);
        return m.matches() ? Optional.of(Integer.parseInt(m.group(2))) : Optional.empty();
    }

    /** Giuong co thuoc dung buong khong - so khop theo ma, ca hai phai dung quy tac. */
    public static boolean bedBelongsToRoom(String bedCode, String roomCode) {
        return isValidRoomCode(roomCode) && roomCodeOfBed(bedCode).filter(roomCode::equals).isPresent();
    }
}
