package kg.alatoo.sayakat.planner.experiment;

import java.io.IOException;
import java.io.InputStream;
import java.io.PrintWriter;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;
import java.util.stream.Collectors;

import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import ai.timefold.solver.core.api.score.buildin.hardmediumsoft.HardMediumSoftScore;
import ai.timefold.solver.core.api.solver.SolutionManager;

import kg.alatoo.sayakat.planner.PlannerSolverFactory;
import kg.alatoo.sayakat.planner.PlannerSolverFactory.Mode;
import kg.alatoo.sayakat.planner.domain.Lodging;
import kg.alatoo.sayakat.planner.domain.Pace;
import kg.alatoo.sayakat.planner.domain.TripDay;
import kg.alatoo.sayakat.planner.domain.TripSolution;
import kg.alatoo.sayakat.planner.domain.Visit;
import kg.alatoo.sayakat.planner.greedy.GreedyPlanner;
import kg.alatoo.sayakat.planner.routing.GeoPoint;
import kg.alatoo.sayakat.planner.routing.HaversineMatrixBuilder;
import kg.alatoo.sayakat.planner.routing.TravelMatrix;
import kg.alatoo.sayakat.planner.solver.TripProblemFactory;
import kg.alatoo.sayakat.planner.solver.TripProblemFactory.CandidateLodging;
import kg.alatoo.sayakat.planner.solver.TripProblemFactory.CandidatePoi;
import kg.alatoo.sayakat.planner.solver.TripProblemFactory.TripRequest;
import kg.alatoo.sayakat.planner.solver.TripSchedule;

@Tag("experiment")
class RealDatasetExperimentTest {

    private static final GeoPoint BISHKEK = new GeoPoint(42.8746, 74.5698);
    private static final GeoPoint OSH = new GeoPoint(40.5283, 72.7985);
    private static final double OSRM_DURATION_FACTOR = 1.25;

    record Scenario(String name, GeoPoint start, LocalDate date, int days, Pace pace, int budget, Set<String> interests) {
    }

    record Dataset(List<CandidatePoi> pois, List<CandidateLodging> lodgings, List<GeoPoint> points, int bishkek, int osh) {
    }

    private static final List<Scenario> SCENARIOS = List.of(
            new Scenario("Bishkek, July, 3 days, intense, lakes", BISHKEK, LocalDate.of(2027, 7, 5), 3, Pace.INTENSE, 40_000,
                    Set.of("LAKE")),
            new Scenario("Bishkek, July, 5 days, balanced, lakes + nature", BISHKEK, LocalDate.of(2027, 7, 5), 5,
                    Pace.MODERATE, 60_000, Set.of("LAKE", "NATURE")),
            new Scenario("Bishkek, July, 10 days, balanced, nature + hiking + lakes", BISHKEK, LocalDate.of(2027, 7, 5), 10,
                    Pace.MODERATE, 120_000, Set.of("NATURE", "HIKING", "LAKE")),
            new Scenario("Bishkek, September, 14 days, balanced, everything", BISHKEK, LocalDate.of(2027, 9, 6), 14,
                    Pace.MODERATE, 200_000, Set.of()),
            new Scenario("Bishkek, January, 5 days, relaxed, history + culture", BISHKEK, LocalDate.of(2027, 1, 11), 5,
                    Pace.RELAXED, 50_000, Set.of("HISTORY", "CULTURE", "MUSEUM")),
            new Scenario("Bishkek, June, 7 days, low budget", BISHKEK, LocalDate.of(2027, 6, 7), 7, Pace.MODERATE, 35_000,
                    Set.of("NATURE", "LAKE")),
            new Scenario("Osh, June, 7 days, intense, history + nature", OSH, LocalDate.of(2027, 6, 7), 7, Pace.INTENSE,
                    90_000, Set.of("HISTORY", "NATURE")),
            new Scenario("Osh, August, 10 days, relaxed, lakes + hiking", OSH, LocalDate.of(2027, 8, 2), 10, Pace.RELAXED,
                    100_000, Set.of("LAKE", "HIKING")));

    @Test
    void run() throws IOException {
        int limit = Integer.parseInt(System.getProperty("exp.limit", "30"));
        String osrmUrl = System.getProperty("exp.osrm", "http://localhost:5000");
        Dataset data = loadDataset();
        TravelMatrix road = osrmMatrix(osrmUrl, data.points());
        TravelMatrix straight = HaversineMatrixBuilder.build(data.points(), 1.4, 50);

        Path dir = Path.of("target", "experiments");
        Files.createDirectories(dir);
        try (PrintWriter out = new PrintWriter(Files.newBufferedWriter(dir.resolve("real-results.csv")))) {
            out.println("scenario,algorithm,hard,medium,soft,feasible,visited,value,travel_min,cost_kgs,late_min,"
                    + "overtime_min,no_lodging,over_budget_kgs,time_ms");
            PlannerSolverFactory.create(Mode.FULL, 3).buildSolver().solve(problem(data, SCENARIOS.get(0), road));

            for (Scenario s : SCENARIOS) {
                Supplier<TripSolution> onRoad = () -> problem(data, s, road);
                SolutionManager<TripSolution, HardMediumSoftScore> roadScorer =
                        SolutionManager.create(PlannerSolverFactory.create(Mode.CONSTRUCTION_ONLY, 1));

                long t0 = System.nanoTime();
                TripSolution greedy = GreedyPlanner.solve(onRoad.get());
                write(out, s, "GREEDY", greedy, roadScorer.update(greedy), t0);

                solve(out, s, "TF_CH", Mode.CONSTRUCTION_ONLY, 60, onRoad);
                solve(out, s, "TF_LS_" + limit + "s", Mode.FULL, limit, onRoad);
                solve(out, s, "HYBRID_" + limit + "s", Mode.FULL, limit, () -> GreedyPlanner.solve(onRoad.get()));

                long t1 = System.nanoTime();
                TripSolution plannedOnStraight = PlannerSolverFactory.create(Mode.FULL, limit).buildSolver()
                        .solve(GreedyPlanner.solve(problem(data, s, straight)));
                TripSolution replayed = replay(plannedOnStraight, onRoad.get());
                write(out, s, "HYBRID_" + limit + "s_STRAIGHT_LINE_PLAN", replayed, roadScorer.update(replayed), t1);
                out.flush();
                System.out.printf("done: %s%n", s.name());
            }
        }
        System.out.println("Results written to " + dir.resolve("real-results.csv").toAbsolutePath());
    }

    private static void solve(PrintWriter out, Scenario s, String name, Mode mode, int limit,
                              Supplier<TripSolution> instance) {
        long start = System.nanoTime();
        TripSolution solved = PlannerSolverFactory.create(mode, limit).buildSolver().solve(instance.get());
        write(out, s, name, solved, solved.getScore(), start);
    }

    private static TripSolution replay(TripSolution planned, TripSolution target) {
        Map<Long, Visit> byId = target.getVisits().stream().collect(Collectors.toMap(Visit::getId, v -> v));
        for (int d = 0; d < planned.getDays().size(); d++) {
            TripDay day = target.getDays().get(d);
            List<Visit> visits = new ArrayList<>();
            for (Visit v : planned.getDays().get(d).getVisits()) {
                visits.add(byId.get(v.getId()));
            }
            day.setVisits(visits);
            visits.forEach(v -> v.setDay(day));
        }
        return target;
    }

    private static TripSolution problem(Dataset data, Scenario s, TravelMatrix matrix) {
        int start = s.start() == OSH ? data.osh() : data.bishkek();
        TripRequest request = new TripRequest(s.date(), s.days(), s.pace(), s.budget(), s.interests());
        return TripProblemFactory.build(request, data.pois(), data.lodgings(),
                Lodging.of(null, "Hotel in start city", start, 2500), start, 12, 45, matrix);
    }

    private static void write(PrintWriter out, Scenario s, String algorithm, TripSolution solution,
                              HardMediumSoftScore score, long startNanos) {
        TripSchedule schedule = TripSchedule.of(solution.getDays());
        long visited = solution.getDays().stream().mapToLong(d -> d.getVisits().size()).sum();
        out.printf(Locale.ROOT, "\"%s\",%s,%d,%d,%d,%b,%d,%d,%d,%d,%d,%d,%d,%d,%d%n", s.name(), algorithm,
                score.hardScore(), score.mediumScore(), score.softScore(), score.isFeasible(), visited,
                schedule.totalValue(), schedule.totalTravelMin(), schedule.totalCostKgs(), schedule.lateMinutes(),
                schedule.overtimeMinutes(), schedule.nightsWithoutLodging(), schedule.overBudgetKgs(),
                (System.nanoTime() - startNanos) / 1_000_000);
    }

    private static Dataset loadDataset() throws IOException {
        List<GeoPoint> points = new ArrayList<>();
        List<CandidatePoi> pois = new ArrayList<>();
        for (String[] r : csv("data/pois.csv", 17)) {
            if (r[0].equals("bishkek")) {
                continue;
            }
            points.add(new GeoPoint(Double.parseDouble(r[5]), Double.parseDouble(r[6])));
            pois.add(new CandidatePoi(pois.size() + 1L, r[1], r[2], r[3].isBlank() ? List.of() : Arrays.asList(r[3].split(";")),
                    points.size() - 1, Integer.parseInt(r[7]), minutes(r[9], 0), minutes(r[10], 24 * 60),
                    Integer.parseInt(r[8]), Integer.parseInt(r[11]), Integer.parseInt(r[12]), Integer.parseInt(r[13])));
        }
        List<CandidateLodging> lodgings = new ArrayList<>();
        for (String[] r : csv("data/lodgings.csv", 7)) {
            points.add(new GeoPoint(Double.parseDouble(r[2]), Double.parseDouble(r[3])));
            lodgings.add(new CandidateLodging(1000L + lodgings.size(), r[1], points.size() - 1, Integer.parseInt(r[4])));
        }
        points.add(BISHKEK);
        points.add(OSH);
        return new Dataset(pois, lodgings, points, points.size() - 2, points.size() - 1);
    }

    private static int minutes(String value, int fallback) {
        if (value.isBlank()) {
            return fallback;
        }
        LocalTime t = LocalTime.parse(value);
        return t.getHour() * 60 + t.getMinute();
    }

    private static List<String[]> csv(String path, int columns) throws IOException {
        try (InputStream in = new ClassPathResource(path).getInputStream()) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8).lines().skip(1)
                    .filter(l -> !l.isBlank()).map(l -> l.split(",", columns)).toList();
        }
    }

    private static TravelMatrix osrmMatrix(String baseUrl, List<GeoPoint> points) throws IOException {
        String coords = points.stream().map(p -> String.format(Locale.ROOT, "%.6f,%.6f", p.lon(), p.lat()))
                .collect(Collectors.joining(";"));
        HttpURLConnection connection = (HttpURLConnection) URI.create(
                baseUrl + "/table/v1/driving/" + coords + "?annotations=duration,distance").toURL().openConnection();
        connection.setConnectTimeout(5_000);
        connection.setReadTimeout(60_000);
        JsonNode json;
        try (InputStream in = connection.getInputStream()) {
            json = new ObjectMapper().readTree(in);
        }
        if (!"Ok".equals(json.path("code").asText())) {
            throw new IllegalStateException("OSRM table failed: " + json.path("code").asText());
        }
        TravelMatrix fallback = HaversineMatrixBuilder.build(points, 1.4, 50);
        int n = points.size();
        int[][] minutes = new int[n][n];
        int[][] meters = new int[n][n];
        Map<String, Integer> missing = new HashMap<>();
        for (int i = 0; i < n; i++) {
            for (int j = 0; j < n; j++) {
                JsonNode d = json.get("durations").get(i).get(j);
                JsonNode m = json.get("distances").get(i).get(j);
                if (d.isNull() || m.isNull()) {
                    minutes[i][j] = fallback.minutes(i, j);
                    meters[i][j] = fallback.meters(i, j);
                    missing.merge("pairs", 1, Integer::sum);
                } else {
                    minutes[i][j] = (int) Math.ceil(d.asDouble() * OSRM_DURATION_FACTOR / 60.0);
                    meters[i][j] = (int) Math.round(m.asDouble());
                }
            }
        }
        System.out.printf("OSRM matrix %dx%d, unroutable pairs: %d%n", n, n, missing.getOrDefault("pairs", 0));
        return new TravelMatrix(minutes, meters);
    }
}
