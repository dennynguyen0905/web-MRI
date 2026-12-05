package com.vrris.pacs.audit;

/**
 * Nơi service khai báo tường minh những giá trị cho dòng audit_log mà aspect không tự biết được:
 * id bệnh nhân, id đối tượng, người thực hiện, và ảnh dữ liệu trước/sau khi sửa.
 *
 * Dữ liệu đặt trong ThreadLocal nên chỉ thuộc về request đang chạy.
 */
public final class AuditContext {

    private static final ThreadLocal<Long> PATIENT_ID = new ThreadLocal<>();
    private static final ThreadLocal<Long> ENTITY_ID = new ThreadLocal<>();
    private static final ThreadLocal<String> ACTOR_USERNAME = new ThreadLocal<>();
    private static final ThreadLocal<Object> BEFORE = new ThreadLocal<>();
    private static final ThreadLocal<Object> AFTER = new ThreadLocal<>();

    private AuditContext() {
    }

    /** Giá trị đang đặt của method @Audited bên ngoài, cất tạm khi vào một method @Audited lồng bên trong. */
    record Scope(Long patientId, Long entityId, String actorUsername, Object before, Object after) {
    }

    public static void recordActorUsername(String username) {
        ACTOR_USERNAME.set(username);
    }

    public static void recordPatientId(Long patientId) {
        PATIENT_ID.set(patientId);
    }

    public static void recordEntityId(Long entityId) {
        ENTITY_ID.set(entityId);
    }

    /** Ảnh dữ liệu trước khi sửa, thường là map các trường bị ảnh hưởng. */
    public static void recordBefore(Object snapshot) {
        BEFORE.set(snapshot);
    }

    /** Ảnh dữ liệu sau khi sửa, cùng dạng với recordBefore. */
    public static void recordAfter(Object snapshot) {
        AFTER.set(snapshot);
    }

    static Long patientId() {
        return PATIENT_ID.get();
    }

    static Long entityId() {
        return ENTITY_ID.get();
    }

    static String actorUsername() {
        return ACTOR_USERNAME.get();
    }

    static Object before() {
        return BEFORE.get();
    }

    static Object after() {
        return AFTER.get();
    }

    /** Cất giá trị hiện tại của method ngoài, nếu có, và xóa sạch cho method sắp chạy. */
    static Scope suspend() {
        Scope outer = new Scope(PATIENT_ID.get(), ENTITY_ID.get(), ACTOR_USERNAME.get(), BEFORE.get(), AFTER.get());
        clear();
        return outer;
    }

    /** Xóa giá trị của method vừa xong và trả lại giá trị của method ngoài; null ở tầng ngoài cùng. */
    static void restore(Scope outer) {
        clear();
        set(PATIENT_ID, outer.patientId());
        set(ENTITY_ID, outer.entityId());
        set(ACTOR_USERNAME, outer.actorUsername());
        set(BEFORE, outer.before());
        set(AFTER, outer.after());
    }

    private static void clear() {
        PATIENT_ID.remove();
        ENTITY_ID.remove();
        ACTOR_USERNAME.remove();
        BEFORE.remove();
        AFTER.remove();
    }

    private static <T> void set(ThreadLocal<T> threadLocal, T value) {
        if (value != null) {
            threadLocal.set(value);
        }
    }
}
