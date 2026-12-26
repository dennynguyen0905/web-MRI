package com.vrris.pacs.service.impl;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.vrris.pacs.enums.DobPrecision;
import com.vrris.pacs.enums.Gender;
import com.vrris.pacs.enums.PrintSection;
import com.vrris.pacs.enums.ReportStatus;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.Report;
import com.vrris.pacs.model.Study;
import com.vrris.pacs.rule.PrintOverviewFields.Field;
import com.vrris.pacs.rule.PrintPagination;
import com.vrris.pacs.rule.PrintText;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;

import java.io.IOException;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Khóa hai đường in vào cùng một file đối chiếu: doc/mau-in/doi-chieu-hai-duong-in.json. Kỳ vọng trong file viết
 * tay theo yêu cầu, không sinh từ code. Bản song sinh bên trình duyệt: features/printing/lib/parity.test.ts.
 */
class PrintParityTest {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Path FIXTURE = Path.of("../doc/mau-in/doi-chieu-hai-duong-in.json");

    @TestFactory
    Stream<DynamicTest> noi_dung_tung_to_phieu() throws IOException {
        return cases("sheets").map(c -> DynamicTest.dynamicTest(c.get("name").asText(), () -> {
            PrintSheet sheet = PrintSheetFactory.build(
                    PrintSection.valueOf(c.get("section").asText()), source(c.get("input")));
            assertThat(toJson(sheet)).isEqualTo(c.get("expected"));
        }));
    }

    @TestFactory
    Stream<DynamicTest> chuan_hoa_chu() throws IOException {
        return cases("clean").map(c -> DynamicTest.dynamicTest(c.get("raw").toString(), () ->
                assertThat(PrintText.clean(c.get("raw").asText())).isEqualTo(c.get("text").asText())));
    }

    @TestFactory
    Stream<DynamicTest> ngat_dong() throws IOException {
        return cases("wrap").map(c -> DynamicTest.dynamicTest(c.get("text").toString(), () ->
                assertThat(PrintText.wrap(c.get("text").asText(), c.get("width").asDouble(), codePoint -> 1))
                        .isEqualTo(strings(c.get("lines")))));
    }

    @TestFactory
    Stream<DynamicTest> chia_trang() throws IOException {
        return cases("pagination").map(c -> DynamicTest.dynamicTest(c.get("name").asText(), () -> {
            List<PrintPagination.Row> rows = stream(c.get("rows")).map(PrintParityTest::row).toList();
            List<List<PrintPagination.Slice>> pages = PrintPagination.paginate(
                    rows, c.get("first").asDouble(), c.get("next").asDouble(), c.get("sign").asDouble());
            assertThat(pages).isEqualTo(stream(c.get("pages"))
                    .map(page -> stream(page).map(s -> new PrintPagination.Slice(
                            s.get(0).asInt(), s.get(1).asInt(), s.get(2).asInt(), s.get(3).asBoolean())).toList())
                    .toList());
        }));
    }

    private static Stream<JsonNode> cases(String group) throws IOException {
        return stream(JSON.readTree(FIXTURE.toFile()).get(group));
    }

    private static Stream<JsonNode> stream(JsonNode array) {
        return StreamSupport.stream(array.spliterator(), false);
    }

    private static List<String> strings(JsonNode array) {
        return stream(array).map(JsonNode::asText).toList();
    }

    private static PrintPagination.Row row(JsonNode r) {
        return new PrintPagination.Row(r.get("gap").asDouble(), r.get("base").asDouble(), r.get("min_height").asDouble(),
                stream(r.get("lines")).map(JsonNode::asDouble).toList(), r.get("keep_with_next").asBoolean(),
                r.get("header").asInt());
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node.get(field);
        return value == null || value.isNull() ? null : value.asText();
    }

    static PrintSource source(JsonNode input) {
        JsonNode p = input.get("patient");
        Patient patient = new Patient();
        patient.setPatientCode(text(p, "patient_code"));
        patient.setFullName(text(p, "full_name"));
        patient.setDateOfBirth(text(p, "date_of_birth") == null ? null : LocalDate.parse(text(p, "date_of_birth")));
        patient.setDobPrecision(DobPrecision.valueOf(text(p, "dob_precision")));
        patient.setGender(Gender.valueOf(text(p, "gender")));
        patient.setSocialInsuranceNo(text(p, "social_insurance_no"));

        JsonNode o = input.get("order");
        ImagingOrder order = new ImagingOrder();
        order.setOrderCode(text(o, "order_code"));
        order.setVisitCode(text(o, "visit_code"));
        order.setOrderingDoctorName(text(o, "ordering_doctor_name"));

        Study study = new Study();
        study.setAccessionNumber(text(input, "accession_number"));

        JsonNode r = input.get("report");
        Report report = null;
        if (!r.isNull()) {
            report = new Report();
            report.setStatus(ReportStatus.valueOf(text(r, "status")));
            report.setTechnique(text(r, "technique"));
            report.setFindings(text(r, "findings"));
            report.setDiagnosis(text(r, "diagnosis"));
            report.setConclusion(text(r, "conclusion"));
            report.setRecommendation(text(r, "recommendation"));
        }
        JsonNode snapshot = input.get("snapshot");
        return new PrintSource(patient, study, order, text(input, "department_name"), text(input, "service_name"),
                text(input, "device_name"), report, r.isNull() ? null : text(r, "created_by_name"),
                snapshot.isNull() ? null : snapshot, text(input, "printed_by"),
                Instant.parse(text(o, "ordered_at_utc")), Instant.parse(text(input, "printed_at_utc")));
    }

    private static JsonNode toJson(PrintSheet sheet) {
        ObjectNode out = JSON.createObjectNode();
        out.put("form_code", sheet.formCode());
        out.put("title", sheet.title());
        out.put("accession_number", sheet.accessionNumber());
        out.put("patient_code", sheet.patientCode());
        out.set("patient", pairs(sheet.patient()));
        ArrayNode sections = out.putArray("sections");
        for (PrintSheet.Section section : sheet.sections()) {
            ObjectNode node = sections.addObject();
            node.put("kind", section.getClass().getSimpleName().toUpperCase());
            node.put("heading", section.heading());
            switch (section) {
                case PrintSheet.Vitals v -> node.set("cells", pairs(v.cells()));
                case PrintSheet.Fields f -> node.set("rows", pairs(f.rows()));
                case PrintSheet.Boxes b -> node.set("boxes", pairs(b.boxes()));
                case PrintSheet.Table t -> {
                    ArrayNode columns = node.putArray("columns");
                    t.columns().forEach(c -> columns.addArray().add(c.title())
                            .add(c.widthMm() == null ? null : c.widthMm().intValue()).add(c.centered()));
                    node.set("rows", JSON.valueToTree(t.rows()));
                }
                case PrintSheet.Empty ignored -> {
                    // Chỉ có tiêu đề.
                }
            }
        }
        ObjectNode signature = out.putObject("signature");
        signature.put("date", sheet.signature().date());
        signature.put("role", sheet.signature().role());
        signature.put("name", sheet.signature().name());
        out.put("printed_by", sheet.printedBy());
        out.put("printed_at", sheet.printedAt());
        out.put("qr", sheet.qrContent());
        return out;
    }

    private static JsonNode pairs(List<Field> fields) {
        List<List<String>> rows = new ArrayList<>();
        fields.forEach(f -> rows.add(List.of(f.label(), f.value())));
        return JSON.valueToTree(rows);
    }
}
