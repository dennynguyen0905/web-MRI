package com.vrris.pacs.enums;

/**
 * Canh bao khi anh xa vi tri HIS (PV1-3) sang danh muc RIS (doc/17-quan-ly-buong-giuong.md muc 6).
 * Day la canh bao, khong phai loi: vi tri khong anh xa duoc thi bo trong de bac si RIS tu chon.
 */
public enum HisLocationWarning {
    POINT_OF_CARE_UNKNOWN,     // 0 - PV1-3 thanh phan 1 khong trung khoa nao dang dung (department.code, type KHOA)
    ROOM_CODE_INVALID,         // 1 - ma buong sai quy tac dat ten (vi du A305)
    ROOM_NOT_FOUND,            // 2 - ma buong dung quy tac nhung khong co / da ngung trong danh muc
    BED_CODE_INVALID,          // 3 - ma giuong sai quy tac dat ten (vi du 12)
    BED_NOT_FOUND,             // 4 - ma giuong dung quy tac nhung khong co / da ngung trong danh muc
    BED_NOT_IN_ROOM,           // 5 - giuong khong thuoc buong HIS gui
    BED_WITHOUT_ROOM,          // 6 - co giuong nhung khong xac dinh duoc buong
    ROOM_WITHOUT_BED,          // 7 - co buong nhung khong co giuong hop le (RIS chi nhan du ca hai)
    DEPARTMENT_ROOM_MISMATCH,  // 8 - khoa theo PV1-3 thanh phan 1 khac khoa quan ly buong
    DEPARTMENT_UNRESOLVED      // 9 - khong suy ra duoc khoa; nguoi dung chon khoa chi dinh
}
