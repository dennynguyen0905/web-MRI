package com.vrris.pacs.service;

import com.vrris.pacs.enums.HisLocationWarning;

import java.util.List;

/**
 * Anh xa vi tri HIS (HL7 PV1-3: point of care ^ phong ^ giuong) sang khoa + buong + giuong trong danh muc RIS
 * (doc/17-quan-ly-buong-giuong.md muc 6, doc/04 muc 6.1). Khong ghi database; khong tu tao buong/giuong moi.
 */
public interface HisLocationMappingService {

    /**
     * @param pointOfCare PV1-3 thanh phan 1 (ma khoa), nullable
     * @param room        PV1-3 thanh phan 2, nullable
     * @param bed         PV1-3 thanh phan 3, nullable
     */
    ResolvedLocation resolve(String pointOfCare, String room, String bed);

    /**
     * Ket qua anh xa. {@code room} va {@code bed} hoac cung co hoac cung null (RIS chi xep giuong khi co du
     * ca hai, doc/17 muc 4.1) va khi co thi chac chan thuoc {@code departmentId}. {@code departmentId} null
     * nghia la chua suy ra duoc khoa. {@code warnings} theo thu tu phat hien, khong trung.
     */
    record ResolvedLocation(Long departmentId, String room, String bed, List<HisLocationWarning> warnings) {

        public boolean hasLocation() {
            return room != null && bed != null;
        }
    }
}
