package kg.alatoo.sayakat.dto.response;

import java.util.List;

public record DayRouteResponse(int dayIndex, boolean byRoad, List<double[]> points, Integer distanceM, Integer durationS) {
}
