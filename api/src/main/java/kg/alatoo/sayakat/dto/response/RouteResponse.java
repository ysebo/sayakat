package kg.alatoo.sayakat.dto.response;

import java.util.List;

public record RouteResponse(Long planId, List<DayRouteResponse> days) {
}
