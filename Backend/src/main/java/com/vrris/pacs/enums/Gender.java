package com.vrris.pacs.enums;

/**
 * Khop cot "patient.gender" (doc/02-erd.md muc 4.5 bang DB/API, database/migrations/V3__patient_order_study.sql).
 */
public enum Gender {
    M,  // 0 male
    F,  // 1 female
    O,  // 2 other
    U   // 3 unknow
}
