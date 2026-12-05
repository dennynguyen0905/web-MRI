package com.vrris.pacs.enums;

/**
 * Khop cot "patient.dob_precision" (doc/02-erd.md muc 4.2): HIS tuyen duoi thuong chi co nam sinh,
 * can biet date_of_birth duoc luu chinh xac toi muc nao de tinh tuoi dung (rule.AgeCalculator).
 */
public enum DobPrecision {
    DAY,    // 0
    MONTH,  // 1
    YEAR    // 2
}
