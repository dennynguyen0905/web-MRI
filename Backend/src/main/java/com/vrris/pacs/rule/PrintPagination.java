package com.vrris.pacs.rule;

import java.util.ArrayList;
import java.util.List;

/**
 * Chia nội dung một phần phiếu in thành các trang A4.
 *
 * Không cắt mất dòng nào, không để tiêu đề đứng một mình cuối trang, lặp hàng tiêu đề cột khi bảng sang trang, và
 * chừa chỗ cho khối ký ở trang cuối. Trang cuối luôn có ít nhất một phần nội dung, không để khối ký đứng một mình.
 *
 * Bản chép đôi của Frontend/src/features/printing/lib/paginate.ts; các ca trong
 * doc/mau-in/doi-chieu-hai-duong-in.json khóa hai bên cho ra cùng một cách chia trang.
 */
public final class PrintPagination {

    /** Hàng từ ngần này dòng trở lên được phép tách giữa hai trang, mỗi bên giữ tối thiểu MIN_LINES dòng. */
    private static final int SPLIT_FROM = 4;
    private static final int MIN_LINES = 2;
    private static final double EPSILON = 1e-6;

    private final List<Row> rows;
    private final double nextCapacity;
    private final List<List<Slice>> pages = new ArrayList<>();
    private double used;
    private double capacity;

    /**
     * Một hàng nội dung.
     *
     * @param gap          khoảng cách phía trên; bỏ khi hàng đứng đầu trang thứ hai trở đi
     * @param base         phần cao cố định: đệm và viền
     * @param minHeight    chiều cao tối thiểu khi hàng không bị tách
     * @param lines        chiều cao từng dòng chữ
     * @param keepWithNext tiêu đề: phải đi cùng hàng kế tiếp
     * @param header       chỉ số hàng tiêu đề cột cần lặp khi sang trang; -1 nếu không có
     */
    public record Row(double gap, double base, double minHeight, List<Double> lines, boolean keepWithNext, int header) {

        /** Chiều cao của phần hàng gồm các dòng từ from đến trước to. */
        public double height(int from, int to) {
            double sum = base + lines.subList(from, to).stream().mapToDouble(Double::doubleValue).sum();
            return from == 0 && to == lines.size() ? Math.max(minHeight, sum) : sum;
        }

        private double height() {
            return height(0, lines.size());
        }

        private double shortestStart() {
            return lines.size() >= SPLIT_FROM ? height(0, MIN_LINES) : height();
        }
    }

    /** Phần của một hàng nằm trên một trang; repeated = hàng tiêu đề cột được lặp lại. */
    public record Slice(int row, int from, int to, boolean repeated) {
    }

    private PrintPagination(List<Row> rows, double firstCapacity, double nextCapacity) {
        this.rows = rows;
        this.nextCapacity = nextCapacity;
        this.capacity = firstCapacity;
        pages.add(new ArrayList<>());
    }

    /**
     * Chia trang.
     *
     * @param firstCapacity chỗ trống cho nội dung ở trang đầu (sau bảng thông tin bệnh nhân)
     * @param nextCapacity  chỗ trống ở các trang sau
     * @param signReserve   phần phải chừa lại ở trang cuối cho khối in và ký
     */
    public static List<List<Slice>> paginate(List<Row> rows, double firstCapacity, double nextCapacity,
                                             double signReserve) {
        PrintPagination p = new PrintPagination(rows, firstCapacity, nextCapacity);
        for (int i = 0; i < rows.size(); i++) {
            p.place(i);
        }
        if (p.used > p.capacity - signReserve + EPSILON) {
            p.moveTailToNewPage();
        }
        return p.pages;
    }

    private void place(int index) {
        Row row = rows.get(index);
        int count = row.lines().size();
        int from = 0;
        while (from < count) {
            boolean top = page().isEmpty();
            boolean fresh = top && pages.size() > 1;
            double gap = from > 0 || fresh ? 0 : row.gap();
            double head = needsHeader(row) ? rows.get(row.header()).height() : 0;
            double available = capacity - used - gap - head + EPSILON;
            double need = row.height(from, count) + (row.keepWithNext() ? startOf(index + 1) : 0);

            int to = need <= available ? count : splitAt(row, from, available);
            if (to == from && fresh) {
                to = forcedSplit(row, from, available);
            }
            if (to > from) {
                addHeaderIfNeeded(row);
                page().add(new Slice(index, from, to, false));
                used += gap + row.height(from, to);
                from = to;
            }
            if (from < count) {
                newPage();
            }
        }
    }

    /** Dòng kết thúc của phần vừa chỗ còn lại; trả về from nếu không nên tách ở đây. */
    private int splitAt(Row row, int from, double available) {
        int count = row.lines().size();
        if (row.keepWithNext() || count - from < SPLIT_FROM) {
            return from;
        }
        int to = Math.min(lastFitting(row, from, available), count - MIN_LINES);
        return to - from >= MIN_LINES ? to : from;
    }

    /** Hàng không vừa cả một trang trống: vẫn phải đặt, ít nhất một dòng, để không mất chữ. */
    private int forcedSplit(Row row, int from, double available) {
        return Math.max(from + 1, lastFitting(row, from, available));
    }

    private int lastFitting(Row row, int from, double available) {
        int to = from;
        while (to < row.lines().size() && row.height(from, to + 1) <= available) {
            to++;
        }
        return to;
    }

    /** Chỗ tối thiểu mà các hàng từ index cần để tiêu đề phía trên không đứng một mình. */
    private double startOf(int index) {
        if (index >= rows.size()) {
            return 0;
        }
        Row row = rows.get(index);
        return row.gap() + (row.keepWithNext() ? row.height() + startOf(index + 1) : row.shortestStart());
    }

    /** Khối ký không đủ chỗ dưới nội dung: chuyển phần cuối của nội dung sang trang mới cùng khối ký. */
    private void moveTailToNewPage() {
        List<Slice> last = page();
        List<Slice> tail = new ArrayList<>();
        Slice end = last.remove(last.size() - 1);
        if (end.to() - end.from() >= SPLIT_FROM) {
            int cut = end.to() - MIN_LINES;
            last.add(new Slice(end.row(), end.from(), cut, end.repeated()));
            tail.add(new Slice(end.row(), cut, end.to(), end.repeated()));
        } else {
            tail.add(end);
            while (!last.isEmpty() && rows.get(last.get(last.size() - 1).row()).keepWithNext()) {
                tail.add(0, last.remove(last.size() - 1));
            }
        }
        if (last.isEmpty() && pages.size() > 1) {
            pages.remove(pages.size() - 1);
        }
        newPage();
        for (Slice slice : tail) {
            Row row = rows.get(slice.row());
            addHeaderIfNeeded(row);
            used += (page().isEmpty() ? 0 : row.gap()) + row.height(slice.from(), slice.to());
            page().add(slice);
        }
    }

    private boolean needsHeader(Row row) {
        if (row.header() < 0) {
            return false;
        }
        List<Slice> page = page();
        if (page.isEmpty()) {
            return true;
        }
        int previous = page.get(page.size() - 1).row();
        return previous != row.header() && rows.get(previous).header() != row.header();
    }

    private void addHeaderIfNeeded(Row row) {
        if (needsHeader(row)) {
            Row header = rows.get(row.header());
            page().add(new Slice(row.header(), 0, header.lines().size(), true));
            used += header.height();
        }
    }

    private void newPage() {
        pages.add(new ArrayList<>());
        used = 0;
        capacity = nextCapacity;
    }

    private List<Slice> page() {
        return pages.get(pages.size() - 1);
    }
}
