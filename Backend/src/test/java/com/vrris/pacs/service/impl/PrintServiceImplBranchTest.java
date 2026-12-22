package com.vrris.pacs.service.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.vrris.pacs.dao.ClinicalSnapshotDao;
import com.vrris.pacs.dao.DeviceDao;
import com.vrris.pacs.dao.ImagingOrderDao;
import com.vrris.pacs.dao.PatientDao;
import com.vrris.pacs.dao.ReportDao;
import com.vrris.pacs.dao.ServiceItemDao;
import com.vrris.pacs.dao.StudyDao;
import com.vrris.pacs.dto.response.PrintDocumentResponse;
import com.vrris.pacs.enums.DobPrecision;
import com.vrris.pacs.enums.Gender;
import com.vrris.pacs.enums.PrintSection;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.model.ClinicalSnapshot;
import com.vrris.pacs.model.Device;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.Report;
import com.vrris.pacs.model.ServiceItem;
import com.vrris.pacs.model.Study;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.http.HttpStatus;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Phủ các phần in (OVERVIEW/LABS/DRUGS/SURGERY/FUNCTIONAL) và nhánh dữ liệu thiếu của PrintServiceImpl. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class PrintServiceImplBranchTest {

    @Mock
    private PatientDao patientDao;
    @Mock
    private StudyDao studyDao;
    @Mock
    private ImagingOrderDao imagingOrderDao;
    @Mock
    private ServiceItemDao serviceItemDao;
    @Mock
    private DeviceDao deviceDao;
    @Mock
    private ReportDao reportDao;
    @Mock
    private ClinicalSnapshotDao clinicalSnapshotDao;
    @Mock
    private PdfPrintRenderer renderer;

    private PrintServiceImpl service;

    @SuppressWarnings("unchecked")
    private final ArgumentCaptor<List<PdfPrintRenderer.Line>> patientCaptor = ArgumentCaptor.forClass(List.class);
    @SuppressWarnings("unchecked")
    private final ArgumentCaptor<List<PdfPrintRenderer.Line>> bodyCaptor = ArgumentCaptor.forClass(List.class);
    private final ArgumentCaptor<PdfPrintRenderer.Table> tableCaptor = ArgumentCaptor.forClass(PdfPrintRenderer.Table.class);
    private final ArgumentCaptor<String> noteCaptor = ArgumentCaptor.forClass(String.class);

    @BeforeEach
    void setUp() {
        Clock clock = Clock.fixed(Instant.parse("2026-12-08T03:00:00Z"), ZoneOffset.UTC);
        service = new PrintServiceImpl(patientDao, studyDao, imagingOrderDao, serviceItemDao, deviceDao, reportDao,
                clinicalSnapshotDao, renderer, new ObjectMapper(), clock);
        Patient p = new Patient();
        p.setId(1L);
        p.setPatientCode("BN0001");
        p.setFullName("Nguyen Van Gia");
        when(patientDao.findById(1L)).thenReturn(Optional.of(p));
        Study s = new Study();
        s.setId(10L);
        s.setOrderId(100L);
        s.setServiceItemId(5L);
        s.setAccessionNumber("CT2612080001");
        when(studyDao.findById(10L)).thenReturn(Optional.of(s));
        ImagingOrder o = new ImagingOrder();
        o.setId(100L);
        o.setPatientId(1L);
        o.setClinicalDiagnosis("Dau dau");
        when(imagingOrderDao.findById(100L)).thenReturn(Optional.of(o));
        when(serviceItemDao.findById(anyLong())).thenReturn(Optional.empty());
        when(reportDao.findCurrentByStudyId(anyLong())).thenReturn(Optional.empty());
        when(clinicalSnapshotDao.findByOrderId(anyLong())).thenReturn(Optional.empty());
        when(renderer.render(anyString(), any(), any(), any(), anyString(), anyString())).thenReturn(new byte[]{1});
    }

    private void snapshot(String payload) {
        ClinicalSnapshot snap = new ClinicalSnapshot();
        snap.setOrderId(100L);
        snap.setPayload(payload);
        when(clinicalSnapshotDao.findByOrderId(100L)).thenReturn(Optional.of(snap));
    }

    private PrintDocumentResponse renderAndCapture(PrintSection section) {
        PrintDocumentResponse r = service.render(1L, 10L, section);
        verify(renderer).render(anyString(), patientCaptor.capture(), bodyCaptor.capture(), tableCaptor.capture(),
                noteCaptor.capture(), anyString());
        return r;
    }

    private static String valueOf(List<PdfPrintRenderer.Line> lines, String label) {
        return lines.stream().filter(l -> l.label().equals(label)).findFirst().orElseThrow().value();
    }

    @Test
    void phan_chuc_nang_khong_bao_cao_lay_chan_doan_chi_dinh_va_ghi_chu() {
        PrintDocumentResponse r = renderAndCapture(PrintSection.FUNCTIONAL);

        assertThat(r.contentType()).isEqualTo("application/pdf");
        assertThat(r.fileName()).contains("BN0001");
        assertThat(valueOf(bodyCaptor.getValue(), "Chan doan")).isEqualTo("Dau dau");
        assertThat(valueOf(bodyCaptor.getValue(), "Ket luan")).isNull();
        assertThat(valueOf(bodyCaptor.getValue(), "May chup")).isNull();
        assertThat(noteCaptor.getValue()).isEqualTo("Ca chup nay chua co bao cao ket qua.");
        assertThat(tableCaptor.getValue()).isNull();
        assertThat(valueOf(patientCaptor.getValue(), "Tuoi")).isEqualTo("—");
        assertThat(valueOf(patientCaptor.getValue(), "Ngay sinh")).isNull();
        assertThat(valueOf(patientCaptor.getValue(), "Gioi tinh")).isNull();
    }

    @Test
    void phan_chuc_nang_co_bao_cao_may_va_thong_tin_benh_nhan_day_du() {
        Patient p = patientDao.findById(1L).orElseThrow();
        p.setDateOfBirth(LocalDate.of(1990, 1, 1));
        p.setDobPrecision(DobPrecision.DAY);
        p.setGender(Gender.F);
        studyDao.findById(10L).orElseThrow().setDeviceId(3L);
        Device d = new Device();
        d.setName("CT 128 lat cat");
        when(deviceDao.findById(3L)).thenReturn(Optional.of(d));
        ServiceItem item = new ServiceItem();
        item.setName("CT so nao");
        when(serviceItemDao.findById(5L)).thenReturn(Optional.of(item));
        Report report = new Report();
        report.setTechnique("Khong tiem thuoc");
        report.setFindings("Binh thuong");
        report.setDiagnosis("Khong bat thuong");
        report.setConclusion("Binh thuong");
        report.setRecommendation("Theo doi");
        when(reportDao.findCurrentByStudyId(10L)).thenReturn(Optional.of(report));

        renderAndCapture(PrintSection.FUNCTIONAL);

        assertThat(valueOf(bodyCaptor.getValue(), "May chup")).isEqualTo("CT 128 lat cat");
        assertThat(valueOf(bodyCaptor.getValue(), "Ten dich vu")).isEqualTo("CT so nao");
        assertThat(valueOf(bodyCaptor.getValue(), "Chan doan")).isEqualTo("Khong bat thuong");
        assertThat(valueOf(bodyCaptor.getValue(), "Khuyen nghi")).isEqualTo("Theo doi");
        assertThat(noteCaptor.getValue()).isEqualTo("Chua co du lieu — cho tich hop HIS.");
        assertThat(valueOf(patientCaptor.getValue(), "Ngay sinh")).isEqualTo("1990-01-01");
        assertThat(valueOf(patientCaptor.getValue(), "Gioi tinh")).isEqualTo("F");
        assertThat(valueOf(patientCaptor.getValue(), "Tuoi")).isNotEqualTo("—");
        assertThat(valueOf(patientCaptor.getValue(), "Chi dinh")).isEqualTo("CT so nao");
    }

    @Test
    void phan_tong_quan_doc_tung_truong_cua_overview() {
        snapshot("{\"overview\": {\"mach\": \"80\", \"huyet_ap\": \"120/80\"}}");

        renderAndCapture(PrintSection.OVERVIEW);

        assertThat(bodyCaptor.getValue()).containsExactly(
                new PdfPrintRenderer.Line("mach", "80"), new PdfPrintRenderer.Line("huyet_ap", "120/80"));
        assertThat(noteCaptor.getValue()).contains("tong quan kham");
    }

    @Test
    void phan_tong_quan_khong_co_snapshot_body_rong() {
        renderAndCapture(PrintSection.OVERVIEW);

        assertThat(bodyCaptor.getValue()).isEmpty();
        assertThat(tableCaptor.getValue()).isNull();
    }

    @Test
    void phan_tong_quan_overview_null_hoac_json_loi_body_rong() {
        snapshot("{\"overview\": null}");
        service.render(1L, 10L, PrintSection.OVERVIEW);
        snapshot("{khong phai json");
        service.render(1L, 10L, PrintSection.OVERVIEW);

        verify(renderer, times(2)).render(anyString(), any(), bodyCaptor.capture(), any(),
                anyString(), anyString());
        assertThat(bodyCaptor.getAllValues()).allSatisfy(b -> assertThat(b).isEmpty());
    }

    @Test
    void phan_xet_nghiem_dung_bang_va_dien_gach_cho_o_thieu() {
        snapshot("{\"labs\": [{\"stt\": 1, \"ten\": \"Cong thuc mau\", \"trang_thai\": null},"
                + " {\"stt\": 2, \"ten\": \"Duong huyet\"}]}");

        renderAndCapture(PrintSection.LABS);

        PdfPrintRenderer.Table table = tableCaptor.getValue();
        assertThat(table.headers()).containsExactly("STT", "Ten xet nghiem", "Trang thai");
        assertThat(table.rows()).containsExactly(
                List.of("1", "Cong thuc mau", "—"), List.of("2", "Duong huyet", "—"));
        assertThat(noteCaptor.getValue()).contains("xet nghiem");
    }

    @Test
    void phan_thuoc_truong_khong_phai_mang_ra_bang_rong() {
        snapshot("{\"drugs\": {\"ten\": \"Paracetamol\"}}");

        renderAndCapture(PrintSection.DRUGS);

        assertThat(tableCaptor.getValue().rows()).isEmpty();
        assertThat(tableCaptor.getValue().headers()).containsExactly("Ten thuoc/vat tu", "So luong", "Don vi");
    }

    @Test
    void phan_phau_thuat_doc_mang_surgery() {
        snapshot("{\"surgery\": [{\"ten\": \"Noi soi\", \"ngay\": \"2026-12-01\", \"ghi_chu\": \"On dinh\"}]}");

        renderAndCapture(PrintSection.SURGERY);

        assertThat(tableCaptor.getValue().rows()).containsExactly(List.of("Noi soi", "2026-12-01", "On dinh"));
    }

    @Test
    void ca_chup_cua_benh_nhan_khac_tra_400() {
        imagingOrderDao.findById(100L).orElseThrow().setPatientId(2L);

        assertThatThrownBy(() -> service.recordPrintEvent(1L, 10L, List.of(PrintSection.LABS)))
                .isInstanceOf(ApiException.class)
                .satisfies(e -> {
                    assertThat(((ApiException) e).getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(((ApiException) e).getCode()).isEqualTo("STUDY_PATIENT_MISMATCH");
                });
    }

    @Test
    void ca_chup_hoac_chi_dinh_khong_ton_tai_tra_404() {
        when(studyDao.findById(11L)).thenReturn(Optional.empty());
        Study orphan = new Study();
        orphan.setOrderId(999L);
        when(studyDao.findById(12L)).thenReturn(Optional.of(orphan));
        when(imagingOrderDao.findById(999L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.render(1L, 11L, PrintSection.LABS))
                .isInstanceOf(ApiException.class)
                .satisfies(e -> assertThat(((ApiException) e).getCode()).isEqualTo("STUDY_NOT_FOUND"));
        assertThatThrownBy(() -> service.render(1L, 12L, PrintSection.LABS))
                .isInstanceOf(ApiException.class)
                .satisfies(e -> assertThat(((ApiException) e).getCode()).isEqualTo("ORDER_NOT_FOUND"));
    }

    @Test
    void ghi_su_kien_in_hop_le_khong_dung_pdf() {
        service.recordPrintEvent(1L, 10L, List.of(PrintSection.FUNCTIONAL));

        verify(renderer, never()).render(any(), any(), any(), any(), any(), any());
    }
}
