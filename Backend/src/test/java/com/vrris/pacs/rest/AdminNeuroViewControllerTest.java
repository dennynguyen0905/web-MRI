package com.vrris.pacs.rest;

import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.integration.NeuroViewGateway;
import com.vrris.pacs.security.JwtService;
import com.vrris.pacs.support.AbstractIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AdminNeuroViewControllerTest extends AbstractIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtService jwtService;

    @MockitoBean
    private NeuroViewGateway neuroViewGateway;

    private String bearer(String role) {
        return "Bearer " + jwtService.generateToken("nguoi.thu", List.of(role));
    }

    @Test
    void admin_xem_duoc_trang_thai() throws Exception {
        when(neuroViewGateway.fetchStatus()).thenReturn(new NeuroViewGateway.Status(true, null, "cuda", "GPU thử", 16.0));
        mockMvc.perform(get("/admin/neuroview/status").header(HttpHeaders.AUTHORIZATION, bearer("ADMIN")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ready").value(true))
                .andExpect(jsonPath("$.device_name").value("GPU thử"))
                .andExpect(jsonPath("$.vram_gb").value(16.0))
                .andExpect(jsonPath("$.running_job").doesNotExist());
    }

    @Test
    void dich_vu_tat_thi_tra_502() throws Exception {
        when(neuroViewGateway.fetchStatus()).thenThrow(
                new ApiException(HttpStatus.BAD_GATEWAY, "NEUROVIEW_UNAVAILABLE", "Không kết nối được NeuroView"));
        mockMvc.perform(get("/admin/neuroview/status").header(HttpHeaders.AUTHORIZATION, bearer("ADMIN")))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.code").value("NEUROVIEW_UNAVAILABLE"));
    }

    @Test
    void vai_tro_khac_va_nguoi_chua_dang_nhap_bi_chan() throws Exception {
        for (String role : List.of("CLINICIAN", "TECHNICIAN", "RADIOLOGIST", "APPROVER")) {
            mockMvc.perform(get("/admin/neuroview/status").header(HttpHeaders.AUTHORIZATION, bearer(role)))
                    .andExpect(status().isForbidden());
        }
        mockMvc.perform(get("/admin/neuroview/status")).andExpect(status().isUnauthorized());
        verifyNoInteractions(neuroViewGateway);
    }
}
