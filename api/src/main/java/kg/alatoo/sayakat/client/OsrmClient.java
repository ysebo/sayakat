package kg.alatoo.sayakat.client;

import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;

import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import kg.alatoo.sayakat.config.properties.RoutingProperties;
import kg.alatoo.sayakat.planner.routing.GeoPoint;

@Component
public class OsrmClient {

    private final RoutingProperties properties;
    private RestClient client;

    public OsrmClient(RoutingProperties properties) {
        this.properties = properties;
    }

    private synchronized RestClient client() {
        if (client == null) {
            client = RestClient.builder()
                    .baseUrl(properties.osrmUrl())
                    .requestFactory(new SimpleClientHttpRequestFactory())
                    .build();
        }
        return client;
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record TableResponse(String code, Double[][] durations, Double[][] distances) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record RouteResponse(String code, List<Route> routes) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Route(double distance, double duration, Geometry geometry) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Geometry(List<double[]> coordinates) {
    }

    public record RoadRoute(List<GeoPoint> points, int distanceM, int durationS) {
    }

    public RoadRoute route(List<GeoPoint> waypoints) {
        RouteResponse response = client().get()
                .uri("/route/v1/driving/{coords}?overview=full&geometries=geojson", coordinates(waypoints))
                .retrieve()
                .body(RouteResponse.class);
        if (response == null || !"Ok".equals(response.code()) || response.routes().isEmpty()) {
            throw new IllegalStateException("OSRM route request failed: " + (response == null ? "empty" : response.code()));
        }
        Route route = response.routes().get(0);
        List<GeoPoint> points = route.geometry().coordinates().stream().map(c -> new GeoPoint(c[1], c[0])).toList();
        return new RoadRoute(points, (int) Math.round(route.distance()),
                (int) Math.round(route.duration() * properties.osrmDurationFactor()));
    }

    private static String coordinates(List<GeoPoint> points) {
        return points.stream()
                .map(p -> String.format(Locale.ROOT, "%.6f,%.6f", p.lon(), p.lat()))
                .collect(Collectors.joining(";"));
    }

    public Double[][][] table(List<GeoPoint> points) {
        String coordinates = coordinates(points);
        TableResponse response = client().get()
                .uri("/table/v1/driving/{coords}?annotations=duration,distance", coordinates)
                .retrieve()
                .body(TableResponse.class);
        if (response == null || !"Ok".equals(response.code())) {
            throw new IllegalStateException("OSRM table request failed: " + (response == null ? "empty" : response.code()));
        }
        Double[][] durations = response.durations();
        for (Double[] row : durations) {
            for (int j = 0; j < row.length; j++) {
                if (row[j] != null) {
                    row[j] = row[j] * properties.osrmDurationFactor();
                }
            }
        }
        return new Double[][][] {durations, response.distances()};
    }
}
