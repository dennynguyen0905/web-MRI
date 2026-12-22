package com.vrris.pacs.dto;

import com.vrris.pacs.dto.response.ExportDocumentResponse;
import com.vrris.pacs.dto.response.PrintDocumentResponse;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** Hai record chứa byte[]: equals/hashCode so NỘI DUNG mảng, toString không in nội dung file. */
class DocumentResponseTest {

    @Test
    void print_document_so_noi_dung_mang_va_khong_in_noi_dung() {
        PrintDocumentResponse a = new PrintDocumentResponse("phieu.pdf", "application/pdf", new byte[] {1, 2, 3});
        PrintDocumentResponse b = new PrintDocumentResponse("phieu.pdf", "application/pdf", new byte[] {1, 2, 3});
        PrintDocumentResponse khacNoiDung = new PrintDocumentResponse("phieu.pdf", "application/pdf", new byte[] {9});
        PrintDocumentResponse khacTen = new PrintDocumentResponse("khac.pdf", "application/pdf", new byte[] {1, 2, 3});
        PrintDocumentResponse rong = new PrintDocumentResponse("phieu.pdf", "application/pdf", null);
        PrintDocumentResponse same = a;
        Object khacKieu = "phieu.pdf";

        assertThat(a.equals(b)).isTrue();
        assertThat(a.hashCode()).isEqualTo(b.hashCode());
        assertThat(a.equals(same)).isTrue();
        assertThat(a.equals(khacNoiDung)).isFalse();
        assertThat(a.equals(khacTen)).isFalse();
        assertThat(a.equals(khacKieu)).isFalse();
        assertThat(a.toString()).contains("phieu.pdf").contains("content=3 bytes");
        assertThat(rong.toString()).contains("content=null");
    }

    @Test
    void export_document_so_moi_truong_va_noi_dung_mang() {
        ExportDocumentResponse a = new ExportDocumentResponse("ds.csv", "text/csv", new byte[] {1, 2}, 2, 5L);
        ExportDocumentResponse b = new ExportDocumentResponse("ds.csv", "text/csv", new byte[] {1, 2}, 2, 5L);
        ExportDocumentResponse same = a;
        Object khacKieu = 5L;

        assertThat(a.equals(b)).isTrue();
        assertThat(a.hashCode()).isEqualTo(b.hashCode());
        assertThat(a.equals(same)).isTrue();
        assertThat(a.equals(khacKieu)).isFalse();
        assertThat(a.equals(new ExportDocumentResponse("ds.csv", "text/csv", new byte[] {1, 2}, 3, 5L))).isFalse();
        assertThat(a.equals(new ExportDocumentResponse("ds.csv", "text/csv", new byte[] {1, 2}, 2, null))).isFalse();
        assertThat(a.equals(new ExportDocumentResponse("ds.csv", "text/plain", new byte[] {1, 2}, 2, 5L))).isFalse();
        assertThat(a.equals(new ExportDocumentResponse("ds.csv", "text/csv", new byte[] {2}, 2, 5L))).isFalse();
        assertThat(a.toString()).contains("rowCount=2").contains("patientId=5").contains("content=2 bytes");
        assertThat(new ExportDocumentResponse("x", "y", null, 0, null).toString()).contains("content=null");
    }
}
