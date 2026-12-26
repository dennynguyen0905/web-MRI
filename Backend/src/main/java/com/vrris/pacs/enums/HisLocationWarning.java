package com.vrris.pacs.enums;

/**
 * Cảnh báo khi ánh xạ vị trí bệnh nhân do HIS gửi sang danh mục buồng/giường của RIS.
 *
 * Đây là cảnh báo, không phải lỗi: vị trí không ánh xạ được thì bỏ trống để bác sĩ RIS tự chọn.
 */
public enum HisLocationWarning {
    /** Mã khoa HIS gửi không trùng khoa nào đang dùng. */
    POINT_OF_CARE_UNKNOWN,
    /** Mã buồng sai quy tắc đặt tên. */
    ROOM_CODE_INVALID,
    /** Mã buồng đúng quy tắc nhưng không có hoặc đã ngừng dùng. */
    ROOM_NOT_FOUND,
    /** Mã giường sai quy tắc đặt tên. */
    BED_CODE_INVALID,
    /** Mã giường đúng quy tắc nhưng không có hoặc đã ngừng dùng. */
    BED_NOT_FOUND,
    /** Giường không thuộc buồng mà HIS gửi. */
    BED_NOT_IN_ROOM,
    /** Có giường nhưng không xác định được buồng. */
    BED_WITHOUT_ROOM,
    /** HIS gửi buồng nhưng không gửi mã giường — RIS chỉ nhận khi đủ cả hai. */
    ROOM_WITHOUT_BED,
    /** Khoa theo mã HIS khác khoa đang quản lý buồng. */
    DEPARTMENT_ROOM_MISMATCH,
    /** Không suy ra được khoa; người dùng phải tự chọn khoa chỉ định. */
    DEPARTMENT_UNRESOLVED
}
