package com.vrris.pacs.rule;

/**
 * Buong con cho hay het cho (doc/17-quan-ly-buong-giuong.md muc 4). Cot room.is_full chi la ban luu
 * nhanh - gia tri dung luon duoc tinh lai bang ham nay tu so giuong, moi lan co nguoi vao/ra giuong.
 *
 * Thuan Java (luat L5): khong import Spring/Hibernate/model/dao/service.
 */
public final class RoomOccupancyRule {

    private RoomOccupancyRule() {
    }

    /**
     * Buong het cho khi co it nhat mot giuong dang dung va MOI giuong dang dung deu co nguoi.
     * Buong khong co giuong dang dung nao (moi giuong ngung dung, hoac chua khai bao) KHONG phai
     * "het cho": no khong co cho de xep nhung cung khong duoc bao day.
     *
     * @param activeBeds         so giuong dang dung (is_active = 1) cua buong
     * @param occupiedActiveBeds so giuong dang dung va dang co nguoi; phai nam trong 0..activeBeds
     */
    public static boolean isFull(int activeBeds, int occupiedActiveBeds) {
        if (activeBeds < 0 || occupiedActiveBeds < 0 || occupiedActiveBeds > activeBeds) {
            throw new IllegalArgumentException(
                    "So giuong khong hop le: dang dung=" + activeBeds + ", co nguoi=" + occupiedActiveBeds);
        }
        return activeBeds > 0 && occupiedActiveBeds == activeBeds;
    }

    /** So giuong dang dung va con trong. */
    public static int freeBeds(int activeBeds, int occupiedActiveBeds) {
        isFull(activeBeds, occupiedActiveBeds);
        return activeBeds - occupiedActiveBeds;
    }
}
