package com.vrris.pacs.integration;

/** PACS đã nhận được request nhưng từ chối nội dung file (thường là không phải DICOM hợp lệ). */
public class PacsRejectedException extends RuntimeException {

    public PacsRejectedException(String message) {
        super(message);
    }
}
