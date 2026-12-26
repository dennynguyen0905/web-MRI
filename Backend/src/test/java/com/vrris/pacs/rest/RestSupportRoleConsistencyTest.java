package com.vrris.pacs.rest;

import com.vrris.pacs.enums.UserRole;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Biểu thức @PreAuthorize phải là hằng số chuỗi lúc biên dịch (giới hạn của annotation Java), nên
 * RestSupport không dùng trực tiếp enums.UserRole được. Test này khóa hai bên với nhau: mọi 'ROLE_X'
 * trong RestSupport phải là một UserRole có thật - gõ sai tên vai trò thì test đỏ, thay vì âm thầm
 * chặn hết mọi người ở runtime.
 */
class RestSupportRoleConsistencyTest {

    private static final Pattern AUTHORITY = Pattern.compile("'(ROLE_[A-Z_]+)'");

    @Test
    void moi_vai_tro_trong_PreAuthorize_deu_co_trong_UserRole() throws Exception {
        List<String> authorities = new ArrayList<>();
        for (Field field : RestSupport.class.getDeclaredFields()) {
            if (Modifier.isStatic(field.getModifiers()) && field.getType() == String.class) {
                field.setAccessible(true);
                Matcher m = AUTHORITY.matcher((String) field.get(null));
                while (m.find()) {
                    authorities.add(m.group(1));
                }
            }
        }

        assertThat(authorities).isNotEmpty();
        assertThat(authorities)
                .allSatisfy(a -> assertThat(UserRole.fromAuthority(a))
                        .as("'%s' trong RestSupport khong khop enums.UserRole nao", a)
                        .isNotNull());
    }
}
