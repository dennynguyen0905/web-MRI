package com.vrris.pacs.service.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.vrris.pacs.dao.AppUserDao;
import com.vrris.pacs.dao.ClinicalSnapshotDao;
import com.vrris.pacs.dao.DepartmentDao;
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
import com.vrris.pacs.enums.ReportStatus;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.model.AppUser;
import com.vrris.pacs.model.ClinicalSnapshot;
import com.vrris.pacs.model.Device;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.Report;
import com.vrris.pacs.model.ServiceItem;
import com.vrris.pacs.model.Study;
import com.vrris.pacs.rule.PrintOverviewFields.Field;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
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
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Phủ các phần in và nhánh dữ liệu thiếu của PrintServiceImpl; cách vẽ PDF ở PdfPrintRendererTest. */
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
    private DepartmentDao departmentDao;
    @Mock
    private ReportDao reportDao;
    @Mock
    private ClinicalSnapshotDao clinicalSnapshotDao;
    @Mock
    private AppUserDao appUserDao;
    @Mock
    private PdfPrintRenderer renderer;

    private PrintServiceImpl service;

    private final ArgumentCaptor<PrintSheet> sheetCaptor = ArgumentCaptor.forClass(PrintSheet.class);

    @BeforeEach
    void setUp() {
        Clock clock = Clock.fixed(Instant.parse("2026-12-08T03:00:00Z"), ZoneOffset.UTC);
        service = new PrintServiceImpl(patientDao, studyDao, imagingOrderDao, serviceItemDao, deviceDao,
                departmentDao, reportDao, clinicalSnapshotDao, appUserDao, renderer, new ObjectMapper(), clock);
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
        when(renderer.render(any())).thenReturn(new byte[]{1});
    }

    private void snapshot(String payload) {
        ClinicalSnapshot snap = new ClinicalSnapshot();
        snap.setOrderId(100L);
        snap.setPayload(payload);
        when(clinicalSnapshotDao.findByOrderId(100L)).thenReturn(Optional.of(snap));
    }

    private Report report(ReportStatus status) {
        Report report = new Report();
        report.setStatus(status);
        report.setCreatedByUserId(7L);
        when(reportDao.findCurrentByStudyId(10L)).thenReturn(Optional.of(report));
        return report;
    }

    private PrintSheet renderAndCapture(PrintSection section) {
        PrintDocumentResponse r = service.render(1L, 10L, section);
        assertThat(r.contentType()).isEqualTo("application/pdf");
        assertThat(r.fileName()).contains("BN0001");
        verify(renderer).render(sheetCaptor.capture());
        return sheetCaptor.getValue();
    }

    private static String valueOf(List<Field> fields, String label) {
        return fields.stream().filter(f -> f.label().equals(label)).findFirst().orElseThrow().value();
    }

    /** Mục nội dung duy nhất của tờ, đúng kiểu mong đợi. */
    private static <T extends PrintSheet.Section> T onlySection(PrintSheet sheet, Class<T> type) {
        assertThat(sheet.sections()).hasSize(1).first().isInstanceOf(type);
        return type.cast(sheet.sections().get(0));
    }

    @Test
    void phan_chuc_nang_khong_bao_cao_thi_422_va_khong_dung_pdf() {
        assertThatThrownBy(() -> service.render(1L, 10L, PrintSection.FUNCTIONAL))
                .isInstanceOf(ApiException.class)
                .satisfies(e -> {
                    assertThat(((ApiException) e).getStatus()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
                    assertThat(((ApiException) e).getCode()).isEqualTo("PRINT_REPORT_NOT_APPROVED");
                });
        verify(renderer, never()).render(any());
    }

    @ParameterizedTest
    @EnumSource(value = ReportStatus.class, names = "APPROVED", mode = EnumSource.Mode.EXCLUDE)
    void phan_chuc_nang_bao_cao_chua_duyet_thi_422(ReportStatus status) {
        report(status);

        assertThatThrownBy(() -> service.render(1L, 10L, PrintSection.FUNCTIONAL))
                .isInstanceOf(ApiException.class)
                .satisfies(e -> assertThat(((ApiException) e).getCode()).isEqualTo("PRINT_REPORT_NOT_APPROVED"));
        verify(renderer, never()).render(any());
    }

    @Test
    void phan_chuc_nang_thieu_du_lieu_phu_thi_in_gach_ngang() {
        report(ReportStatus.APPROVED);

        PrintSheet sheet = renderAndCapture(PrintSection.FUNCTIONAL);

        PrintSheet.Fields service = (PrintSheet.Fields) sheet.sections().get(0);
        assertThat(service.rows()).extracting(Field::value).containsOnly("—");
        PrintSheet.Boxes result = (PrintSheet.Boxes) sheet.sections().get(1);
        assertThat(result.boxes()).extracting(Field::value).containsOnly("—");
        assertThat(valueOf(sheet.patient(), "Ngày sinh / Tuổi")).isEqualTo("—");
        assertThat(valueOf(sheet.patient(), "Giới tính")).isEqualTo("—");
        assertThat(sheet.signature().name()).isEqualTo("—");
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
        AppUser author = new AppUser();
        author.setFullName("BS Doc Ket Qua");
        when(appUserDao.findById(7L)).thenReturn(Optional.of(author));
        Report report = report(ReportStatus.APPROVED);
        report.setTechnique("Khong tiem thuoc");
        report.setFindings("Nhu mo dong nhat");
        report.setDiagnosis("Khong bat thuong");
        report.setConclusion("Binh thuong");
        report.setRecommendation("Theo doi");

        PrintSheet sheet = renderAndCapture(PrintSection.FUNCTIONAL);

        assertThat(((PrintSheet.Fields) sheet.sections().get(0)).rows()).containsExactly(
                new Field("Tên dịch vụ", "CT so nao"), new Field("Máy chụp", "CT 128 lat cat"),
                new Field("Chẩn đoán", "Khong bat thuong"));
        assertThat(((PrintSheet.Boxes) sheet.sections().get(1)).boxes()).containsExactly(
                new Field("KỸ THUẬT", "Khong tiem thuoc"), new Field("MÔ TẢ", "Nhu mo dong nhat"),
                new Field("KẾT LUẬN", "Binh thuong"), new Field("KHUYẾN NGHỊ", "Theo doi"));
        assertThat(valueOf(sheet.patient(), "Ngày sinh / Tuổi")).isEqualTo("01/01/1990 (36 tuổi)");
        assertThat(valueOf(sheet.patient(), "Giới tính")).isEqualTo("Nữ");
        assertThat(valueOf(sheet.patient(), "Chỉ định")).isEqualTo("CT so nao");
        assertThat(sheet.signature().name()).isEqualTo("BS Doc Ket Qua");
    }

    @Test
    void phan_tong_quan_doc_tung_truong_cua_overview() {
        snapshot("{\"overview\": {\"mach\": \"80\", \"ghi_chu_rieng\": \"On dinh\"}}");

        PrintSheet.Fields fields = onlySection(renderAndCapture(PrintSection.OVERVIEW), PrintSheet.Fields.class);

        // Khóa không nằm trong danh mục nhãn chuẩn vẫn được in nguyên tên, không bị bỏ.
        assertThat(fields.rows()).containsExactly(new Field("mach", "80"), new Field("ghi_chu_rieng", "On dinh"));
    }

    @Test
    void phan_tong_quan_khong_co_snapshot_thi_in_muc_trong() {
        onlySection(renderAndCapture(PrintSection.OVERVIEW), PrintSheet.Empty.class);
    }

    @Test
    void phan_tong_quan_overview_null_hoac_json_loi_thi_in_muc_trong() {
        snapshot("{\"overview\": null}");
        service.render(1L, 10L, PrintSection.OVERVIEW);
        snapshot("{khong phai json");
        service.render(1L, 10L, PrintSection.OVERVIEW);

        verify(renderer, times(2)).render(sheetCaptor.capture());
        assertThat(sheetCaptor.getAllValues()).allSatisfy(sheet -> onlySection(sheet, PrintSheet.Empty.class));
    }

    @Test
    void phan_xet_nghiem_dung_bang_va_dien_gach_cho_o_thieu() {
        snapshot("{\"labs\": [{\"stt\": 1, \"ten\": \"Cong thuc mau\", \"trang_thai\": null},"
                + " {\"stt\": 2, \"ten\": \"Duong huyet\"}]}");

        PrintSheet.Table table = onlySection(renderAndCapture(PrintSection.LABS), PrintSheet.Table.class);

        assertThat(table.columns()).extracting(PrintSheet.Column::title)
                .containsExactly("STT", "Tên xét nghiệm", "Trạng thái");
        assertThat(table.rows()).containsExactly(
                List.of("1", "Cong thuc mau", "—"), List.of("2", "Duong huyet", "—"));
    }

    @Test
    void phan_thuoc_truong_khong_phai_mang_thi_in_muc_trong() {
        snapshot("{\"drugs\": {\"ten\": \"Paracetamol\"}}");

        PrintSheet.Empty empty = onlySection(renderAndCapture(PrintSection.DRUGS), PrintSheet.Empty.class);

        assertThat(empty.heading()).isEqualTo("DANH MỤC THUỐC / VẬT TƯ");
    }

    @Test
    void phan_phau_thuat_doc_mang_surgery() {
        snapshot("{\"surgery\": [{\"ten\": \"Noi soi\", \"ngay\": \"2026-12-01\", \"ghi_chu\": \"On dinh\"}]}");

        PrintSheet.Table table = onlySection(renderAndCapture(PrintSection.SURGERY), PrintSheet.Table.class);

        assertThat(table.rows()).containsExactly(List.of("1", "Noi soi", "01/12/2026", "On dinh"));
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
        report(ReportStatus.APPROVED);

        service.recordPrintEvent(1L, 10L, List.of(PrintSection.FUNCTIONAL));

        verify(renderer, never()).render(any());
    }
}
