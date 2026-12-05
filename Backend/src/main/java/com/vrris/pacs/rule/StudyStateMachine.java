package com.vrris.pacs.rule;

import com.vrris.pacs.enums.StudyStatus;

import java.util.Arrays;
import java.util.List;

/**
 * State machine của ca chụp: trả lời "cặp (from, to) này có phải một bước chuyển hợp lệ không".
 *
 * Nguồn duy nhất của các cặp hợp lệ là enum TransitionCode; lớp này chỉ tra cứu.
 * Câu hỏi "ai được làm và cần điều kiện gì" thuộc về TransitionPolicy.
 */
public final class StudyStateMachine {

    private StudyStateMachine() {
    }

    /** Mã bước chuyển của cặp (from, to); null nếu cặp không hợp lệ hoặc tham số null. */
    public static TransitionCode resolveTransitionCode(StudyStatus from, StudyStatus to) {
        if (from == null || to == null) {
            return null;
        }
        for (TransitionCode code : TransitionCode.values()) {
            if (code.from() == from && code.to() == to) {
                return code;
            }
        }
        return null;
    }

    /** Các bước chuyển có thể đi từ một trạng thái; rỗng với CANCELLED vì đó là trạng thái cuối. */
    public static List<TransitionCode> transitionsFrom(StudyStatus from) {
        return Arrays.stream(TransitionCode.values())
                .filter(code -> code.from() == from)
                .toList();
    }
}
