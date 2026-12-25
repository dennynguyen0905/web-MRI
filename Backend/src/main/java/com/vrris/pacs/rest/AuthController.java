package com.vrris.pacs.rest;

import com.vrris.pacs.dto.request.LoginRequest;
import com.vrris.pacs.dto.response.CurrentUserResponse;
import com.vrris.pacs.dto.response.LoginResponse;
import com.vrris.pacs.security.ViewerAccessCookie;
import com.vrris.pacs.service.AuthService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/auth")
@Tag(name = "auth", description = "Đăng nhập, đăng xuất, người dùng hiện tại")
public class AuthController {

    private final AuthService authService;
    private final ViewerAccessCookie viewerAccessCookie;

    public AuthController(AuthService authService, ViewerAccessCookie viewerAccessCookie) {
        this.authService = authService;
        this.viewerAccessCookie = viewerAccessCookie;
    }

    @PostMapping("/login")
    @Operation(summary = "Đăng nhập")
    public LoginResponse login(@Valid @RequestBody LoginRequest request, HttpServletRequest httpRequest,
                               HttpServletResponse httpResponse) {
        LoginResponse login = authService.login(request);
        revokeImageAccess(httpRequest, httpResponse);
        return login;
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Đăng xuất")
    public void logout(HttpServletRequest httpRequest, HttpServletResponse httpResponse) {
        authService.logout();
        revokeImageAccess(httpRequest, httpResponse);
    }

    /** Người dùng sau trên cùng máy không được xem tiếp ảnh mà người trước đã mở. */
    private void revokeImageAccess(HttpServletRequest httpRequest, HttpServletResponse httpResponse) {
        httpResponse.addHeader(HttpHeaders.SET_COOKIE, viewerAccessCookie.clear(httpRequest).toString());
    }

    @GetMapping("/me")
    @Operation(summary = "Người dùng và vai trò hiện tại")
    public CurrentUserResponse getCurrentUser() {
        return authService.getCurrentUser();
    }
}
