package com.vrris.pacs.service;

import com.vrris.pacs.dto.request.BedAssignRequest;
import com.vrris.pacs.dto.response.BedAssignmentResponse;
import com.vrris.pacs.enums.PatientClass;

import java.util.Optional;

/** Xep / chuyen / tra giuong (doc/17-quan-ly-buong-giuong.md muc 4). */
public interface BedAssignmentService {

    /**
     * Xep benh nhan vao giuong. Benh nhan da nam dung giuong nay: giu nguyen, khong ghi gi them.
     * Dang nam giuong khac: chuyen giuong (dong dot cu, mo dot moi). Giuong dang co nguoi khac: 409.
     */
    BedAssignmentResponse assign(Long bedId, BedAssignRequest request);

    /** Tra giuong (xuat vien / roi giuong). Giuong khong co nguoi: 409 BED_NOT_OCCUPIED. */
    BedAssignmentResponse release(Long bedId);

    /**
     * Dung khi chi dinh chuyen sang ngoai tru: tra giuong cua benh nhan NEU benh nhan dang nam dung giuong
     * {@code bedCode} (giuong ghi tren chi dinh). Dang nam giuong khac hoac khong nam giuong nao: khong lam gi
     * (tra Optional rong) - giuong do thuoc chi dinh khac, khong duoc tra nham. Day la he qua giu du lieu nhat
     * quan chu khong phai viec "chon giuong" nen KHONG doi quyen bed.assign (doc/17 muc 4.1).
     */
    Optional<BedAssignmentResponse> releaseIfPatientAt(Long patientId, String bedCode);

    /**
     * Dung khi tao / sua chi dinh co chon buong + giuong: kiem tra cap ma (dung quy tac dat ten, ton tai,
     * buong thuoc khoa chi dinh, benh nhan noi tru) roi xep / chuyen benh nhan vao giuong do. Chi goi khi
     * chi dinh THAT SU co buong hoac giuong; nguoi goi phai co quyen xep giuong (ADMIN, CLINICIAN).
     */
    BedAssignmentResponse placePatientForOrder(Long patientId, String visitCode, Long orderingDepartmentId,
                                               PatientClass patientClass, String roomCode, String bedCode);
}
