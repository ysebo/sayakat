package kg.alatoo.sayakat.dataset;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalTime;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

import kg.alatoo.sayakat.entity.enums.PoiCategory;

class DatasetFilesTest {

    private static final double MIN_LAT = 39.1;
    private static final double MAX_LAT = 43.4;
    private static final double MIN_LON = 69.2;
    private static final double MAX_LON = 80.4;

    @Test
    void poisAreValid() throws IOException {
        List<String[]> rows = read("data/pois.csv", 17);
        Set<String> ids = new HashSet<>();
        Set<String> categories = new HashSet<>(Arrays.stream(PoiCategory.values()).map(Enum::name).toList());

        assertThat(rows).hasSizeGreaterThanOrEqualTo(90);
        for (String[] r : rows) {
            String id = r[0];
            assertThat(ids.add(id)).as("duplicate id %s", id).isTrue();
            assertThat(r[1]).as("name of %s", id).isNotBlank();
            assertThat(categories).as("category of %s", id).contains(r[2]);
            assertInsideKyrgyzstan(id, Double.parseDouble(r[5]), Double.parseDouble(r[6]));
            assertThat(Integer.parseInt(r[7])).as("duration of %s", id).isBetween(10, 600);
            assertThat(Integer.parseInt(r[8])).as("cost of %s", id).isBetween(0, 10_000);
            if (!r[9].isBlank() || !r[10].isBlank()) {
                assertThat(LocalTime.parse(r[9])).as("hours of %s", id).isBefore(LocalTime.parse(r[10]));
            }
            assertThat(Integer.parseInt(r[11])).as("season start of %s", id).isBetween(1, 12);
            assertThat(Integer.parseInt(r[12])).as("season end of %s", id).isBetween(1, 12);
            assertThat(Integer.parseInt(r[13])).as("popularity of %s", id).isBetween(1, 5);
            assertThat(r[15]).as("image of %s", id).matches("|https://.+");
        }
    }

    @Test
    void lodgingsAreValid() throws IOException {
        List<String[]> rows = read("data/lodgings.csv", 7);
        Set<String> ids = new HashSet<>();

        assertThat(rows).hasSizeGreaterThanOrEqualTo(25);
        for (String[] r : rows) {
            assertThat(ids.add(r[0])).as("duplicate id %s", r[0]).isTrue();
            assertInsideKyrgyzstan(r[0], Double.parseDouble(r[2]), Double.parseDouble(r[3]));
            assertThat(Integer.parseInt(r[4])).as("price of %s", r[0]).isPositive();
            assertThat(Integer.parseInt(r[5])).as("capacity of %s", r[0]).isPositive();
        }
    }

    private static void assertInsideKyrgyzstan(String id, double lat, double lon) {
        assertThat(lat).as("latitude of %s", id).isBetween(MIN_LAT, MAX_LAT);
        assertThat(lon).as("longitude of %s", id).isBetween(MIN_LON, MAX_LON);
    }

    private static List<String[]> read(String path, int columns) throws IOException {
        try (InputStream in = new ClassPathResource(path).getInputStream()) {
            List<String> lines = new String(in.readAllBytes(), StandardCharsets.UTF_8).lines()
                    .skip(1)
                    .filter(line -> !line.isBlank())
                    .toList();
            List<String[]> rows = lines.stream().map(line -> line.split(",", columns)).toList();
            for (String[] row : rows) {
                assertThat(row).as("columns in row %s", row[0]).hasSize(columns);
            }
            return rows;
        }
    }
}
