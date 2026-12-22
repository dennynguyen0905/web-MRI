package com.vrris.pacs.model;

import org.junit.jupiter.api.Test;

import java.util.HashSet;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/** Role so sánh bằng mã vai trò, để Set&lt;Role&gt; của AppUser không nhân đôi cùng một vai trò. */
class RoleTest {

    @Test
    void hai_vai_tro_cung_ma_bang_nhau_du_khac_id_va_ten() {
        Role a = new Role("ADMIN", "Quan tri");
        a.setId(1L);
        Role b = new Role();
        b.setId(2L);
        b.setCode("ADMIN");
        b.setName("Admin");

        assertThat(a).isEqualTo(b);
        assertThat(a.hashCode()).isEqualTo(b.hashCode());
        // Phản xạ: equals với chính nó (gọi thẳng để kiểm nhánh `this == o` của Role.equals).
        Role same = a;
        assertThat(a.equals(same)).isTrue();
        Set<Role> set = new HashSet<>(Set.of(a));
        set.add(b);
        assertThat(set).hasSize(1);
        assertThat(b.getId()).isEqualTo(2L);
        assertThat(b.getName()).isEqualTo("Admin");
    }

    @Test
    void khac_ma_hoac_khac_kieu_thi_khong_bang() {
        Role a = new Role("ADMIN", "Quan tri");

        assertThat(a).isNotEqualTo(new Role("TECHNICIAN", "KTV"));
        Object khacKieu = "ADMIN";
        assertThat(a.equals(khacKieu)).isFalse();
        assertThat(a.equals(null)).isFalse();
    }
}
