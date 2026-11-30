package kg.alatoo.sayakat.exception;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;

class GlobalExceptionHandlerTest {

    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();

    @Test
    void mapsIntegrityViolationToConflict() {
        ProblemDetail problem = handler.handleDataIntegrity(
                new DataIntegrityViolationException("fk", new IllegalStateException("trip_plan_stop_poi_id_fkey")));

        assertThat(problem.getStatus()).isEqualTo(HttpStatus.CONFLICT.value());
        assertThat(problem.getDetail()).doesNotContain("trip_plan_stop");
    }
}
