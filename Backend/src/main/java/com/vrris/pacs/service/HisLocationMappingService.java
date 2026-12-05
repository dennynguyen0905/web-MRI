package com.vrris.pacs.service;

import com.vrris.pacs.enums.HisLocationWarning;

import java.util.List;

/**
 * Ánh xạ vị trí bệnh nhân do HIS gửi (khoa ^ buồng ^ giường) sang khoa, buồng, giường trong danh mục RIS.
 *
 * Chỉ đọc danh mục: không ghi CSDL và không tự tạo buồng/giường mới.
 */
public interface HisLocationMappingService {

    /**
     * Ánh xạ một vị trí HIS sang danh mục RIS.
     *
     * @param pointOfCare mã khoa do HIS gửi, có thể null
     * @param room        mã buồng do HIS gửi, có thể null
     * @param bed         mã giường do HIS gửi, có thể null
     */
    ResolvedLocation resolve(String pointOfCare, String room, String bed);

    /**
     * Kết quả ánh xạ.
     *
     * {@code room} và {@code bed} hoặc cùng có hoặc cùng null — RIS chỉ xếp giường khi có đủ cả hai —
     * và khi có thì chắc chắn thuộc {@code departmentId}. {@code departmentId} null nghĩa là chưa suy ra
     * được khoa. {@code warnings} theo thứ tự phát hiện, không trùng.
     */
    record ResolvedLocation(Long departmentId, String room, String bed, List<HisLocationWarning> warnings) {

        public boolean hasLocation() {
            return room != null && bed != null;
        }
    }
}
