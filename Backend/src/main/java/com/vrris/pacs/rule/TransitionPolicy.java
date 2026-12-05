package com.vrris.pacs.rule;

import com.vrris.pacs.enums.UserRole;

import java.util.Objects;
import java.util.Optional;
import java.util.Set;

/**
 * Luật "ai được thực hiện bước chuyển Tx và cần điều kiện gì". Thuần Java để unit test trực tiếp,
 * không cần Spring hay CSDL.
 *
 * Thứ tự kiểm: vai trò (403) trước, điều kiện nghiệp vụ (409 hoặc 422) sau. Trả về vi phạm ĐẦU TIÊN
 * gặp phải, hoặc Optional.empty() nếu được phép. Tầng service đổi Kind sang HTTP status và ném
 * ApiException; việc thay đổi dữ liệu của từng bước vẫn nằm ở tầng service.
 *
 * Những điểm sau đã cài ở đây nhưng CHƯA được nhóm xác nhận: ADMIN giải phóng khóa ở T4,
 * ADMIN/APPROVER ở T9, ADMIN/TECHNICIAN ở T10, người duyệt phải khác người đọc (T6, T7),
 * bắt buộc có technique và conclusion ở T5.
 */
public final class TransitionPolicy {

    private TransitionPolicy() {
    }

    /** Loại vi phạm — tầng service đổi sang HTTP status 403 / 409 / 422. */
    public enum Kind {
        FORBIDDEN, CONFLICT, UNPROCESSABLE
    }

    public record Violation(Kind kind, String code, String message) {
    }

    /** Người gọi: id người dùng và các vai trò, lấy từ JWT. */
    public record Actor(Long userId, Set<UserRole> roles) {

        public Actor {
            Objects.requireNonNull(userId, "userId");
            roles = roles == null ? Set.of() : Set.copyOf(roles);
        }

        boolean has(UserRole role) {
            return roles.contains(role);
        }
    }

    /** Các trường của ca chụp mà luật cần đọc. */
    public record StudyFacts(String studyInstanceUid, Long readingUserId, Long approvingUserId) {

        boolean hasImage() {
            return studyInstanceUid != null && !studyInstanceUid.isBlank();
        }
    }

    /** Báo cáo hiện hành; null nếu ca chưa có báo cáo. */
    public record ReportFacts(String technique, String conclusion, Long createdByUserId) {
    }

    public static Optional<Violation> check(TransitionCode code, Actor actor, StudyFacts study,
                                            ReportFacts report, String reason) {
        Objects.requireNonNull(code, "code");
        Objects.requireNonNull(actor, "actor");
        Objects.requireNonNull(study, "study");
        return switch (code) {
            case T2 -> checkT2(actor, study);
            case T3 -> checkT3(actor, study);
            case T4 -> checkT4(actor, study, reason);
            case T5 -> checkT5(actor, study, report);
            case T6 -> checkT6(actor, study, report);
            case T7 -> checkT7(actor, study, report);
            case T8 -> checkT8(actor, study, reason);
            case T9 -> checkT9(actor, reason);
            case T10 -> checkT10(actor, study, reason);
        };
    }

    private static Optional<Violation> checkT2(Actor actor, StudyFacts study) {
        if (!actor.has(UserRole.ADMIN) && !actor.has(UserRole.TECHNICIAN)) {
            return forbidden("Chi TECHNICIAN va ADMIN duoc chuyen SCHEDULED -> UNREAD");
        }
        if (!study.hasImage()) {
            return violation(Kind.UNPROCESSABLE, "STUDY_NO_DICOM_IMAGE",
                    "Chua co study_instance_uid, khong the chuyen sang UNREAD");
        }
        return Optional.empty();
    }

    private static Optional<Violation> checkT3(Actor actor, StudyFacts study) {
        if (!actor.has(UserRole.RADIOLOGIST)) {
            return forbidden("Chi RADIOLOGIST duoc mo ca de doc");
        }
        if (study.readingUserId() != null && !study.readingUserId().equals(actor.userId())) {
            return violation(Kind.CONFLICT, "STUDY_LOCKED_BY_ANOTHER", "Ca chup dang duoc mo doc boi bac si khac");
        }
        return Optional.empty();
    }

    private static Optional<Violation> checkT4(Actor actor, StudyFacts study, String reason) {
        if (!actor.has(UserRole.ADMIN)) {
            if (!actor.has(UserRole.RADIOLOGIST)) {
                return forbidden("Khong co quyen giai phong khoa hoac bo do ca chup");
            }
            if (!actor.userId().equals(study.readingUserId())) {
                return violation(Kind.FORBIDDEN, "REPORT_NOT_HOLDER", "Chi nguoi dang giu ca duoc bo do");
            }
        }
        return requireReason(reason, "T4 (bo do) bat buoc co ly do");
    }

    private static Optional<Violation> checkT5(Actor actor, StudyFacts study, ReportFacts report) {
        if (!actor.has(UserRole.RADIOLOGIST)) {
            return forbidden("Chi RADIOLOGIST duoc chot doc ca chup");
        }
        if (!actor.userId().equals(study.readingUserId())) {
            return violation(Kind.FORBIDDEN, "REPORT_NOT_HOLDER", "Chi nguoi dang giu ca duoc chot doc");
        }
        if (report == null || isBlank(report.technique()) || isBlank(report.conclusion())) {
            return violation(Kind.UNPROCESSABLE, "REPORT_INCOMPLETE",
                    "Ky thuat va ket luan khong duoc de trong khi chot doc");
        }
        return Optional.empty();
    }

    private static Optional<Violation> checkT6(Actor actor, StudyFacts study, ReportFacts report) {
        if (!actor.has(UserRole.APPROVER)) {
            return forbidden("Chi APPROVER duoc mo ca de duyet");
        }
        return requireApproverNotReader(actor, study, report);
    }

    private static Optional<Violation> checkT7(Actor actor, StudyFacts study, ReportFacts report) {
        if (actor.has(UserRole.ADMIN) && !actor.has(UserRole.APPROVER)) {
            return violation(Kind.FORBIDDEN, "ADMIN_CANNOT_APPROVE", "ADMIN khong duoc duyet bao cao");
        }
        if (!actor.has(UserRole.APPROVER)) {
            return forbidden("Chi APPROVER duoc duyet ca chup");
        }
        if (!actor.userId().equals(study.approvingUserId())) {
            return violation(Kind.FORBIDDEN, "NOT_APPROVING_HOLDER", "Chi nguoi da mo duyet duoc duyet ca chup nay");
        }
        Optional<Violation> notReader = requireApproverNotReader(actor, study, report);
        if (notReader.isPresent()) {
            return notReader;
        }
        if (report == null) {
            return violation(Kind.UNPROCESSABLE, "REPORT_INCOMPLETE", "Ca chup chua co bao cao, khong the duyet");
        }
        return Optional.empty();
    }

    /** Khi ca đang APPROVING, chỉ người đang giữ khóa duyệt mới thao tác được trên ca. */
    private static Optional<Violation> checkT8(Actor actor, StudyFacts study, String reason) {
        if (!actor.has(UserRole.APPROVER)) {
            return forbidden("Chi APPROVER duoc tra lai ca chup de sua");
        }
        if (!actor.userId().equals(study.approvingUserId())) {
            return violation(Kind.FORBIDDEN, "NOT_APPROVING_HOLDER", "Chi nguoi da mo duyet duoc tra lai ca chup nay");
        }
        return requireReason(reason, "T8 (tra lai) bat buoc co ly do");
    }

    private static Optional<Violation> checkT9(Actor actor, String reason) {
        if (!actor.has(UserRole.ADMIN) && !actor.has(UserRole.APPROVER)) {
            return forbidden("Chi ADMIN hoac APPROVER duoc mo lai ca da duyet");
        }
        return requireReason(reason, "T9 (mo lai ca da duyet) bat buoc co ly do");
    }

    private static Optional<Violation> checkT10(Actor actor, StudyFacts study, String reason) {
        if (!actor.has(UserRole.ADMIN) && !actor.has(UserRole.TECHNICIAN)) {
            return forbidden("Chi ADMIN va TECHNICIAN duoc huy ca chup");
        }
        if (study.hasImage()) {
            return violation(Kind.UNPROCESSABLE, "CANNOT_CANCEL_STUDY_WITH_IMAGE",
                    "Khong the huy ca chup da co anh trong PACS (study_instance_uid khong null)");
        }
        return requireReason(reason, "T10 (huy ca chup) bat buoc co ly do");
    }

    private static Optional<Violation> requireApproverNotReader(Actor actor, StudyFacts study, ReportFacts report) {
        if (actor.userId().equals(study.readingUserId())
                || (report != null && actor.userId().equals(report.createdByUserId()))) {
            return violation(Kind.FORBIDDEN, "APPROVER_CANNOT_BE_READER", "Nguoi duyet khong duoc la nguoi doc bao cao");
        }
        return Optional.empty();
    }

    private static Optional<Violation> requireReason(String reason, String message) {
        return isBlank(reason)
                ? violation(Kind.UNPROCESSABLE, "TRANSITION_REASON_REQUIRED", message)
                : Optional.empty();
    }

    private static Optional<Violation> forbidden(String message) {
        return violation(Kind.FORBIDDEN, "FORBIDDEN", message);
    }

    private static Optional<Violation> violation(Kind kind, String code, String message) {
        return Optional.of(new Violation(kind, code, message));
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
