package com.vrris.pacs.support;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.vrris.pacs.dao.BedAssignmentDao;
import com.vrris.pacs.dao.BedDao;
import com.vrris.pacs.dao.DepartmentDao;
import com.vrris.pacs.dao.PatientDao;
import com.vrris.pacs.dao.RoomDao;
import com.vrris.pacs.dao.ServiceItemDao;
import com.vrris.pacs.enums.DepartmentType;
import com.vrris.pacs.enums.DobPrecision;
import com.vrris.pacs.enums.Gender;
import com.vrris.pacs.enums.Modality;
import com.vrris.pacs.model.Bed;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.Room;
import com.vrris.pacs.model.ServiceItem;
import com.vrris.pacs.rule.RoomBedNamingRule;
import com.vrris.pacs.security.JwtService;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/**
 * Lop goc cho test buong/giuong: dung san khoa, buong, giuong, benh nhan toi thieu (khong phu thuoc
 * seed V12 - test bo qua file do) va vai ham tien ich. Moi test chay trong 1 giao dich va tu rollback.
 */
@Transactional
public abstract class AbstractBedIntegrationTest extends AbstractIntegrationTest {

    @Autowired
    protected MockMvc mockMvc;
    @Autowired
    protected ObjectMapper objectMapper;
    @Autowired
    protected JwtService jwtService;
    @Autowired
    protected PatientDao patientDao;
    @Autowired
    protected DepartmentDao departmentDao;
    @Autowired
    protected RoomDao roomDao;
    @Autowired
    protected BedDao bedDao;
    @Autowired
    protected BedAssignmentDao bedAssignmentDao;
    @Autowired
    protected ServiceItemDao serviceItemDao;
    @Autowired
    protected JdbcTemplate jdbcTemplate;
    @PersistenceContext
    protected EntityManager entityManager;

    protected String token(String username, String role) {
        return jwtService.generateToken(username, List.of(role));
    }

    protected Patient savePatient(String code) {
        Patient p = new Patient();
        p.setPatientCode(code);
        p.setFullName("Benh nhan " + code);
        p.setDobPrecision(DobPrecision.DAY);
        p.setGender(Gender.U);
        LocalDateTime now = LocalDateTime.now();
        p.setCreatedAt(now);
        p.setUpdatedAt(now);
        return patientDao.save(p);
    }

    protected Department saveDepartment(String code) {
        Department d = new Department();
        d.setCode(code);
        d.setName("Khoa " + code);
        d.setType(DepartmentType.KHOA);
        d.setSortOrder(1);
        d.setIsActive(true);
        return departmentDao.save(d);
    }

    protected ServiceItem saveServiceItem(String code) {
        ServiceItem s = new ServiceItem();
        s.setCode(code);
        s.setName("Dich vu " + code);
        s.setModality(Modality.CT);
        s.setIsActive(true);
        return serviceItemDao.save(s);
    }

    /** Tao buong {@code code} (dung quy tac dat ten) thuoc khoa, kem {@code bedCount} giuong code.1 .. code.N. */
    protected Room saveRoom(Long departmentId, String code, int bedCount) {
        Room r = new Room();
        r.setCode(code);
        r.setFloorNo(RoomBedNamingRule.floorOf(code));
        r.setDepartmentId(departmentId);
        r.setIsActive(true);
        r.setIsFull(false);
        Room saved = roomDao.save(r);
        for (int i = 1; i <= bedCount; i++) {
            Bed b = new Bed();
            b.setRoomId(saved.getId());
            b.setCode(RoomBedNamingRule.bedCode(code, i));
            b.setBedNo(i);
            b.setIsActive(true);
            b.setIsOccupied(false);
            bedDao.save(b);
        }
        return saved;
    }

    protected List<Bed> bedsOf(Room room) {
        return new ArrayList<>(bedDao.findActiveByRoomId(room.getId(), false));
    }

    protected Bed bed(String code) {
        return bedDao.findByCode(code).orElseThrow();
    }

    /** Ghi xuong database va bo persistence context de lan doc sau phai di qua SQL that. */
    protected void flushAndClear() {
        entityManager.flush();
        entityManager.clear();
    }

    protected int countOpenAssignments() {
        flushAndClear();
        Integer n = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM bed_assignment WHERE released_at IS NULL", Integer.class);
        return n == null ? 0 : n;
    }

    protected int countAssignments() {
        flushAndClear();
        Integer n = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM bed_assignment", Integer.class);
        return n == null ? 0 : n;
    }
}
