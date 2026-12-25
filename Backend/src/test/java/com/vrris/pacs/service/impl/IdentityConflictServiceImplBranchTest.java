package com.vrris.pacs.service.impl;

import com.vrris.pacs.dao.AppUserDao;
import com.vrris.pacs.dao.IdentityConflictDao;
import com.vrris.pacs.dao.PatientDao;
import com.vrris.pacs.dto.request.ConflictResolutionRequest;
import com.vrris.pacs.dto.response.IdentityConflictResponse;
import com.vrris.pacs.enums.ConflictResolution;
import com.vrris.pacs.enums.ConflictSource;
import com.vrris.pacs.enums.DobPrecision;
import com.vrris.pacs.enums.Gender;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.mapper.IdentityConflictMapperImpl;
import com.vrris.pacs.model.AppUser;
import com.vrris.pacs.model.IdentityConflict;
import com.vrris.pacs.model.Patient;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Phủ các nhánh áp giá trị theo từng trường và kiểm ngày sinh của IdentityConflictServiceImpl. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class IdentityConflictServiceImplBranchTest {

    @Mock
    private IdentityConflictDao identityConflictDao;
    @Mock
    private PatientDao patientDao;
    @Mock
    private AppUserDao appUserDao;

    private IdentityConflictServiceImpl service;
    private Patient patient;

    @BeforeEach
    void setUp() {
        Clock clock = Clock.fixed(Instant.parse("2026-12-08T03:00:00Z"), ZoneOffset.UTC);
        service = new IdentityConflictServiceImpl(identityConflictDao, patientDao, appUserDao,
                new IdentityConflictMapperImpl(), clock);
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                "ktv01", null, List.of(new SimpleGrantedAuthority("ROLE_TECHNICIAN"))));
        patient = new Patient();
        patient.setId(1L);
        patient.setPatientCode("BN0001");
        patient.setFullName("Nguyen Van Gia");
        patient.setAddress("Ha Noi");
        patient.setPhone("0900000001");
        when(patientDao.findById(1L)).thenReturn(Optional.of(patient));
        when(patientDao.findByPhone(anyString())).thenReturn(List.of());
        when(patientDao.findByPatientCode(anyString())).thenReturn(Optional.empty());
        when(patientDao.findBySocialInsuranceNo(anyString())).thenReturn(Optional.empty());
        when(identityConflictDao.save(any())).thenAnswer(inv -> inv.getArgument(0));
        AppUser me = new AppUser();
        me.setId(7L);
        me.setUsername("ktv01");
        me.setFullName("Ky Thuat Vien");
        when(appUserDao.findByUsername("ktv01")).thenReturn(Optional.of(me));
        when(appUserDao.findById(7L)).thenReturn(Optional.of(me));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private IdentityConflict pending(String field, String hisValue) {
        IdentityConflict c = new IdentityConflict();
        c.setId(50L);
        c.setPatientId(1L);
        c.setSource(ConflictSource.HIS);
        c.setFieldName(field);
        c.setHisValue(hisValue);
        c.setDetectedAt(LocalDateTime.of(2026, 12, 1, 8, 0));
        c.setResolution(ConflictResolution.PENDING);
        when(identityConflictDao.findById(50L)).thenReturn(Optional.of(c));
        return c;
    }

    private static ConflictResolutionRequest takeHis() {
        return new ConflictResolutionRequest(ConflictResolution.TAKE_HIS, null, null);
    }

    private static ConflictResolutionRequest manual(String value) {
        return new ConflictResolutionRequest(ConflictResolution.MANUAL_EDIT, value, null);
    }

    private static void assertApi(ThrowingCallable call, HttpStatus status, String code) {
        assertThatThrownBy(call)
                .isInstanceOf(ApiException.class)
                .satisfies(e -> {
                    ApiException ex = (ApiException) e;
                    assertThat(ex.getStatus()).isEqualTo(status);
                    assertThat(ex.getCode()).isEqualTo(code);
                });
    }

    @Test
    void giai_quyet_voi_resolution_pending_tra_400() {
        pending("address", "HCM");

        assertApi(() -> service.resolve(50L, new ConflictResolutionRequest(ConflictResolution.PENDING, null, null)),
                HttpStatus.BAD_REQUEST, "VALIDATION_ERROR");
    }

    @Test
    void nhap_tay_gia_tri_rong_tra_400() {
        pending("address", "HCM");

        assertApi(() -> service.resolve(50L, manual("   ")), HttpStatus.BAD_REQUEST, "VALIDATION_ERROR");
    }

    @Test
    void lay_his_gia_tri_trong_tra_422() {
        pending("address", "  ");

        assertApi(() -> service.resolve(50L, takeHis()), HttpStatus.UNPROCESSABLE_ENTITY, "IDENTITY_CONFLICT_VALUE_INVALID");
    }

    @Test
    void lech_chua_gan_benh_nhan_tra_422() {
        pending("address", "HCM").setPatientId(null);

        assertApi(() -> service.resolve(50L, takeHis()),
                HttpStatus.UNPROCESSABLE_ENTITY, "IDENTITY_CONFLICT_PATIENT_NOT_LINKED");
    }

    @Test
    void benh_nhan_da_bi_xoa_tra_422() {
        pending("address", "HCM").setPatientId(2L);
        when(patientDao.findById(2L)).thenReturn(Optional.empty());

        assertApi(() -> service.resolve(50L, takeHis()),
                HttpStatus.UNPROCESSABLE_ENTITY, "IDENTITY_CONFLICT_PATIENT_NOT_LINKED");
    }

    @Test
    void lay_his_dia_chi_cap_nhat_benh_nhan_va_nguoi_giai_quyet() {
        pending("address", " Ho Chi Minh ");

        IdentityConflictResponse r = service.resolve(50L, takeHis());

        assertThat(patient.getAddress()).isEqualTo("Ho Chi Minh");
        assertThat(patient.getUpdatedBy()).isEqualTo("ktv01");
        verify(patientDao).save(patient);
        assertThat(r.resolution()).isEqualTo(ConflictResolution.TAKE_HIS);
        assertThat(r.resolvedBy().username()).isEqualTo("ktv01");
        assertThat(r.resolvedAt()).isEqualTo(LocalDateTime.of(2026, 12, 8, 3, 0));
    }

    @Test
    void nhap_tay_ma_benh_nhan_va_so_bhxh_khi_khong_trung() {
        pending("patient_code", null);
        service.resolve(50L, manual("BN0099"));
        assertThat(patient.getPatientCode()).isEqualTo("BN0099");

        pending("social_insurance_no", null);
        when(patientDao.findBySocialInsuranceNo("SV4010000000001")).thenReturn(Optional.of(patient));
        service.resolve(50L, manual("SV4010000000001"));
        assertThat(patient.getSocialInsuranceNo()).isEqualTo("SV4010000000001");
    }

    @Test
    void ma_benh_nhan_da_thuoc_nguoi_khac_tra_409() {
        pending("patient_code", "BN0002");
        Patient other = new Patient();
        other.setId(2L);
        when(patientDao.findByPatientCode("BN0002")).thenReturn(Optional.of(other));

        assertApi(() -> service.resolve(50L, takeHis()), HttpStatus.CONFLICT, "PATIENT_DUPLICATE_CODE");
        verify(patientDao, never()).save(any());
    }

    @Test
    void so_bhxh_da_thuoc_nguoi_khac_tra_409() {
        pending("social_insurance_no", "SV4010000000002");
        Patient other = new Patient();
        other.setId(2L);
        other.setPatientCode("BN0002");
        when(patientDao.findBySocialInsuranceNo("SV4010000000002")).thenReturn(Optional.of(other));

        assertApi(() -> service.resolve(50L, takeHis()), HttpStatus.CONFLICT, "PATIENT_SUSPECTED_DUPLICATE");
    }

    @Test
    void doi_so_dien_thoai_trung_bo_ba_voi_nguoi_khac_tra_409() {
        patient.setDateOfBirth(LocalDate.of(1990, 5, 1));
        pending("phone", "0900000002");
        Patient twin = new Patient();
        twin.setId(3L);
        twin.setPatientCode("BN0003");
        twin.setFullName("Nguyen Van Gia");
        twin.setDateOfBirth(LocalDate.of(1990, 5, 1));
        when(patientDao.findByPhone("0900000002")).thenReturn(List.of(twin));

        assertApi(() -> service.resolve(50L, takeHis()), HttpStatus.CONFLICT, "PATIENT_SUSPECTED_DUPLICATE_PHONE");
    }

    @Test
    void doi_ho_ten_va_gioi_tinh() {
        pending("full_name", "Tran Thi Gia");
        service.resolve(50L, takeHis());
        assertThat(patient.getFullName()).isEqualTo("Tran Thi Gia");

        pending("gender", "f");
        service.resolve(50L, takeHis());
        assertThat(patient.getGender()).isEqualTo(Gender.F);
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {"O", "u"})
    void gioi_tinh_khac_nam_nu_tu_HIS_tra_422_khong_ghi_vao_ho_so(String value) {
        Gender before = patient.getGender();
        pending("gender", value);

        assertApi(() -> service.resolve(50L, takeHis()), HttpStatus.UNPROCESSABLE_ENTITY, "IDENTITY_CONFLICT_VALUE_INVALID");
        assertThat(patient.getGender()).isEqualTo(before);
    }

    @Test
    void gioi_tinh_sai_tra_422() {
        pending("gender", "X");

        assertApi(() -> service.resolve(50L, takeHis()), HttpStatus.UNPROCESSABLE_ENTITY, "IDENTITY_CONFLICT_VALUE_INVALID");
    }

    @Test
    void ngay_sinh_theo_nam_thang_va_ngay_dat_dung_do_chinh_xac() {
        pending("date_of_birth", "1985");
        service.resolve(50L, takeHis());
        assertThat(patient.getDateOfBirth()).isEqualTo(LocalDate.of(1985, 1, 1));
        assertThat(patient.getDobPrecision()).isEqualTo(DobPrecision.YEAR);

        pending("date_of_birth", "1985-07");
        service.resolve(50L, takeHis());
        assertThat(patient.getDateOfBirth()).isEqualTo(LocalDate.of(1985, 7, 1));
        assertThat(patient.getDobPrecision()).isEqualTo(DobPrecision.MONTH);

        pending("date_of_birth", "1985-07-20");
        service.resolve(50L, takeHis());
        assertThat(patient.getDateOfBirth()).isEqualTo(LocalDate.of(1985, 7, 20));
        assertThat(patient.getDobPrecision()).isEqualTo(DobPrecision.DAY);
    }

    @Test
    void ngay_sinh_sai_dinh_dang_khong_ton_tai_hoac_ngoai_khoang_tra_422() {
        for (String bad : List.of("85", "19a5", "20/07/1985", "2025-02-30", "2027-01-01", "1850", "1899-12")) {
            pending("date_of_birth", bad);
            assertApi(() -> service.resolve(50L, takeHis()),
                    HttpStatus.UNPROCESSABLE_ENTITY, "IDENTITY_CONFLICT_VALUE_INVALID");
        }
        assertThat(patient.getDateOfBirth()).isNull();
    }

    @Test
    void truong_chua_ho_tro_tra_422() {
        pending("email", "a@b.c");

        assertApi(() -> service.resolve(50L, takeHis()),
                HttpStatus.UNPROCESSABLE_ENTITY, "IDENTITY_CONFLICT_FIELD_UNSUPPORTED");
    }

    @Test
    void giu_ris_khong_dong_vao_benh_nhan_va_khong_co_nguoi_dung_trong_csdl() {
        pending("address", "HCM");
        when(appUserDao.findByUsername("ktv01")).thenReturn(Optional.empty());

        IdentityConflictResponse r = service.resolve(50L,
                new ConflictResolutionRequest(ConflictResolution.KEEP_RIS, null, null));

        assertThat(r.resolution()).isEqualTo(ConflictResolution.KEEP_RIS);
        assertThat(r.resolvedBy()).isNull();
        assertThat(patient.getAddress()).isEqualTo("Ha Noi");
        verify(patientDao, never()).save(any());
    }
}
