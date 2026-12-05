package com.vrris.pacs.rule;

/**
 * Buồng còn chỗ hay hết chỗ.
 *
 * Cột room.is_full chỉ là bản lưu nhanh — giá trị đúng luôn được tính lại bằng hàm này từ số giường,
 * mỗi lần có người vào hoặc ra giường.
 */
public final class RoomOccupancyRule {

    private RoomOccupancyRule() {
    }

    /**
     * Buồng hết chỗ khi có ít nhất một giường đang dùng và MỌI giường đang dùng đều có người.
     * Buồng không có giường đang dùng nào thì KHÔNG phải "hết chỗ": nó không có chỗ để xếp,
     * nhưng cũng không được báo đầy.
     *
     * @param activeBeds         số giường đang dùng của buồng
     * @param occupiedActiveBeds số giường đang dùng và đang có người; phải nằm trong 0..activeBeds
     */
    public static boolean isFull(int activeBeds, int occupiedActiveBeds) {
        if (activeBeds < 0 || occupiedActiveBeds < 0 || occupiedActiveBeds > activeBeds) {
            throw new IllegalArgumentException(
                    "So giuong khong hop le: dang dung=" + activeBeds + ", co nguoi=" + occupiedActiveBeds);
        }
        return activeBeds > 0 && occupiedActiveBeds == activeBeds;
    }

    /** Số giường đang dùng và còn trống. */
    public static int freeBeds(int activeBeds, int occupiedActiveBeds) {
        isFull(activeBeds, occupiedActiveBeds);
        return activeBeds - occupiedActiveBeds;
    }
}
