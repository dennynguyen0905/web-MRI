package com.vrris.pacs.enums;

/**
 * Cac phan in duoc cua phieu ket qua (Task 5). Tuong ung 5 tab lam sang o README muc 3.3.
 *
 * Trong 8 tuan chi FUNCTIONAL la du lieu that cua RIS (ten dich vu + noi dung bao cao);
 * OVERVIEW/LABS doc tu clinical_snapshot (du lieu gia, seed); DRUGS/SURGERY con rong -
 * cho tich hop HIS (doc/01-scope.md muc 3.3). In ra van tao file, nhung ghi ro la chua co du lieu.
 */
public enum PrintSection {
    OVERVIEW,    // 0
    LABS,        // 1
    FUNCTIONAL,  // 2
    DRUGS,       // 3
    SURGERY      // 4
}
