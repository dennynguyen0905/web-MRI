package com.vrris.pacs.dto.request;

import java.time.LocalDate;
import java.util.List;

/**
 * Bo loc dung chung cua worklist: GET /studies (IN-07) va GET /studies/status-counts (IN-09) nhan
 * y nguyen bo tham so nay - khop mo ta openapi "ap dung cung bo filter voi GET /studies, tru status
 * va tab".
 *
 * Gom 13 tham so query thanh mot doi tuong thay vi truyen roi tung tham so xuong service/dao: hai
 * tham so String canh nhau (patientCode/fullName/visitCode/orderCode) rat de goi sai thu tu ma
 * compiler khong bao duoc.
 *
 * Gia tri null hoac rong (ke ca danh sach rong) = khong loc theo dieu kien do. Cac truong con la
 * String tho (tab/status/modality/patientClass/timeField) vi tang rest khong phu thuoc enums/ -
 * service chiu trach nhiem parse va tra VALIDATION_ERROR (400) khi sai.
 */
public record WorklistFilterRequest(
        String tab,
        List<String> status,
        List<Long> departmentId,
        List<Long> deviceId,
        String modality,
        String patientClass,
        String timeField,
        LocalDate dateFrom,
        LocalDate dateTo,
        String patientCode,
        String fullName,
        String visitCode,
        String orderCode
) {
}
