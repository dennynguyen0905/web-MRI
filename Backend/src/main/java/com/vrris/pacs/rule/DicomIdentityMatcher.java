package com.vrris.pacs.rule;

import java.util.ArrayList;
import java.util.List;

/**
 * So tag định danh trong file DICOM với ca chụp trong RIS (doc/07 mục 7.4: khóa nối ba chiều
 * Accession Number / PatientID / StudyInstanceUID).
 *
 * Chỉ coi là LỆCH khi cả hai phía đều có giá trị và khác nhau. Tag trống trong file (máy chụp không ghi)
 * hoặc RIS chưa có giá trị (ca chưa có study_instance_uid) thì không có gì để so, không phải lệch.
 */
public final class DicomIdentityMatcher {

    /** Tên trường ghi vào identity_conflict.field_name. */
    public static final String FIELD_ACCESSION_NUMBER = "accession_number";
    public static final String FIELD_PATIENT_CODE = "patient_code";
    public static final String FIELD_STUDY_INSTANCE_UID = "study_instance_uid";

    private DicomIdentityMatcher() {
    }

    /** Một trường lệch: giá trị bên RIS và giá trị đọc từ file DICOM. */
    public record Mismatch(String fieldName, String risValue, String fileValue) {
    }

    /**
     * @return các trường lệch, theo thứ tự accession_number, patient_code, study_instance_uid; rỗng nếu khớp
     */
    public static List<Mismatch> compare(String risAccessionNumber, String risPatientCode, String risStudyInstanceUid,
                                         String fileAccessionNumber, String filePatientId, String fileStudyInstanceUid) {
        List<Mismatch> result = new ArrayList<>();
        add(result, FIELD_ACCESSION_NUMBER, risAccessionNumber, fileAccessionNumber);
        add(result, FIELD_PATIENT_CODE, risPatientCode, filePatientId);
        add(result, FIELD_STUDY_INSTANCE_UID, risStudyInstanceUid, fileStudyInstanceUid);
        return result;
    }

    private static void add(List<Mismatch> out, String field, String ris, String file) {
        String r = trimToNull(ris);
        String f = trimToNull(file);
        if (r != null && f != null && !r.equals(f)) {
            out.add(new Mismatch(field, r, f));
        }
    }

    private static String trimToNull(String s) {
        if (s == null) {
            return null;
        }
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }
}
