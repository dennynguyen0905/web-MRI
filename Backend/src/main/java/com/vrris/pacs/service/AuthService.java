package com.vrris.pacs.service;

import com.vrris.pacs.dto.request.LoginRequest;
import com.vrris.pacs.dto.response.CurrentUserResponse;
import com.vrris.pacs.dto.response.LoginResponse;

/** Đăng nhập, đăng xuất và lấy thông tin người đang đăng nhập. */
public interface AuthService {

    /**
     * Đăng nhập và phát JWT. Sai tên đăng nhập hoặc mật khẩu, tài khoản bị vô hiệu hóa, hoặc tài khoản
     * đang bị khóa tạm vì sai quá nhiều lần đều trả cùng một lỗi 401 (không tiết lộ username có tồn tại).
     */
    LoginResponse login(LoginRequest request);

    /** Thông tin người đang đăng nhập, suy từ token. Chưa đăng nhập hoặc token không hợp lệ: 401. */
    CurrentUserResponse getCurrentUser();

    /** Service không phải làm gì vì JWT là stateless, frontend tự xóa token; cookie xem ảnh do AuthController xóa. */
    void logout();
}
