package com.vrris.pacs.architecture;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.domain.JavaMethod;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.lang.ArchRule;
import com.vrris.pacs.rest.AuthController;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.methods;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices;


/**
 * R-05 (doc/15-kien-truc-backend.md mục 5): mỗi luật dưới đây = 1 test (riêng L8 tách thành l8a-l8d).
 * Vi phạm làm `mvn verify` đỏ - đây là cơ chế thực thi R-05, không phải chỉ ghi trong tài liệu.
 */
class LayeredArchitectureTest {

    private static final String BASE = "com.vrris.pacs";

    private static JavaClasses classes;

    @BeforeAll
    static void importClasses() {
        classes = new ClassFileImporter()
                .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
                .importPackages(BASE);
    }

    @Test
    void l1_rest_khong_phu_thuoc_dao_hibernateDao_model() {
        ArchRule rule = noClasses().that().resideInAPackage(BASE + ".rest..")
                .should().dependOnClassesThat().resideInAnyPackage(
                        BASE + ".dao..", BASE + ".hibernateDao..", BASE + ".model..");
        rule.check(classes);
    }

    @Test
    void l2_dto_khong_import_model() {
        ArchRule rule = noClasses().that().resideInAPackage(BASE + ".dto..")
                .should().dependOnClassesThat().resideInAPackage(BASE + ".model..");
        rule.check(classes);
    }

    @Test
    void l3_service_khong_dung_hibernateDao_hay_integration_impl() {
        ArchRule rule = noClasses().that().resideInAPackage(BASE + ".service..")
                .should().dependOnClassesThat().resideInAnyPackage(
                        BASE + ".hibernateDao..", BASE + ".integration.impl..");
        rule.check(classes);
    }

    @Test
    void l4_chi_hibernateDao_va_config_duoc_phep_phu_thuoc_hibernateDao() {
        ArchRule rule = noClasses().that().resideOutsideOfPackages(BASE + ".hibernateDao..", BASE + ".config..")
                .should().dependOnClassesThat().resideInAPackage(BASE + ".hibernateDao..");
        rule.check(classes);
    }

    @Test
    void l5_rule_chi_phu_thuoc_enu_va_jdk() {
        ArchRule rule = classes().that().resideInAPackage(BASE + ".rule..")
                .should().onlyDependOnClassesThat()
                .resideInAnyPackage(BASE + ".rule..", BASE + ".enums..", "java..");
        rule.check(classes);
    }

    @Test
    void l6_transactional_chi_trong_service_impl() {
        // @Transactional của Spring đặt ở METHOD (service.impl.*ServiceImpl), không đặt ở class -
        // phải dùng methods(), không dùng classes() (classes().areAnnotatedWith chỉ bắt annotation
        // cấp class và sẽ báo "không có class nào được kiểm" nếu dùng nhầm ở đây).
        ArchRule rule = methods().that().areAnnotatedWith(Transactional.class)
                .should().beDeclaredInClassesThat().resideInAPackage(BASE + ".service.impl..");
        rule.check(classes);
    }

    @Test
    void l7_khong_co_cycle_giua_cac_package() {
        slices().matching(BASE + ".(*)..")
                .should().beFreeOfCycles()
                .check(classes);
    }

    @Test
    void l8a_lop_RestController_phai_ten_ket_thuc_Controller() {
        ArchRule rule = classes().that().areAnnotatedWith(RestController.class)
                .should().haveSimpleNameEndingWith("Controller");
        rule.check(classes);
    }

    @Test
    void l8b_lop_ten_Controller_phai_nam_trong_rest() {
        ArchRule rule = classes().that().haveSimpleNameEndingWith("Controller")
                .should().resideInAPackage(BASE + ".rest..");
        rule.check(classes);
    }

    @Test
    void l8c_lop_ten_ServiceImpl_phai_nam_trong_service_impl() {
        ArchRule rule = classes().that().haveSimpleNameEndingWith("ServiceImpl")
                .should().resideInAPackage(BASE + ".service.impl..");
        rule.check(classes);
    }

    @Test
    void l8d_lop_ten_DaoImpl_phai_nam_trong_hibernateDao() {
        ArchRule rule = classes().that().haveSimpleNameEndingWith("DaoImpl")
                .should().resideInAPackage(BASE + ".hibernateDao..");
        rule.check(classes);
    }

    /**
     * L10 (IN-14, "mặc định từ chối" ở doc/06 mục 1): MỌI handler HTTP trong tầng rest phải có
     * @PreAuthorize.
     *
     * Vì sao cần luật này: SecurityConfig chỉ phân biệt "có token / không token"
     * (anyRequest().authenticated()), còn vai trò chặn ở từng method bằng @PreAuthorize. Nghĩa là
     * thêm một @GetMapping mà quên annotation thì endpoint đó mở cho CẢ NĂM vai trò, và không có
     * gì báo - mvn verify vẫn xanh. Luật này biến cái quên đó thành build đỏ.
     *
     * AuthController chỉ cần "đã đăng nhập" chứ không phân biệt vai trò (doc/06 mục 3 cho cả 5
     * vai trò). ClientLogController cũng chỉ cần đăng nhập: mọi vai trò đều có thể báo lỗi của
     * chính mình, và SecurityConfig bắt buộc JWT cho mọi request còn lại.
     */
    @Test
    void l10_moi_handler_rest_phai_co_preauthorize() {
        ArchRule rule = methods().that()
                .areDeclaredInClassesThat().resideInAPackage(BASE + ".rest..")
                .and().areDeclaredInClassesThat().areNotAssignableTo(AuthController.class)
                .and(CodeUnitPredicates.notClientLogController())
                .and(CodeUnitPredicates.laHandlerHttp())
                .should().beAnnotatedWith(PreAuthorize.class)
                .because("thieu @PreAuthorize nghia la endpoint mo cho ca 5 vai tro (doc/06 muc 1: mac dinh tu choi)");
        rule.check(classes);
    }

    /** Vì ngữ pháp của ArchUnit không có sẵn "method có một trong các annotation này". */
    private static final class CodeUnitPredicates {
        private CodeUnitPredicates() {
        }

        static DescribedPredicate<JavaMethod> laHandlerHttp() {
            return new DescribedPredicate<>("la handler HTTP (@GetMapping/@PostMapping/...)") {
                @Override
                public boolean test(JavaMethod method) {
                    // ClientLogController intentionally allows every authenticated role.
                    if (method.getOwner().getName()
                            .equals("com.vrris.pacs.rest.ClientLogController")
                            && method.getName().equals("record")) {
                        return false;
                    }
                    return method.isAnnotatedWith(GetMapping.class)
                            || method.isAnnotatedWith(PostMapping.class)
                            || method.isAnnotatedWith(PutMapping.class)
                            || method.isAnnotatedWith(PatchMapping.class)
                            || method.isAnnotatedWith(DeleteMapping.class)
                            || method.isAnnotatedWith(RequestMapping.class);
                }
            };
        }

        static DescribedPredicate<JavaMethod> notClientLogController() {
            return new DescribedPredicate<>("not declared in ClientLogController") {
                @Override
                public boolean test(JavaMethod method) {
                    return !method.getOwner().getName().equals(BASE + ".rest.ClientLogController");
                }
            };
        }
    }

    @Test
    void l9_khong_dung_interface_spring_data_jpa_repository() {
        // R-05 quyết định 2: DAO tự viết, không dùng JpaRepository/CrudRepository/... Dùng tên lớp
        // đầy đủ (không import trực tiếp) để ArchUnit không bắt buộc Spring Data phải có trên
        // classpath test module này.
        ArchRule rule = noClasses().should()
                .implement("org.springframework.data.repository.Repository");
        rule.check(classes);
    }
}
