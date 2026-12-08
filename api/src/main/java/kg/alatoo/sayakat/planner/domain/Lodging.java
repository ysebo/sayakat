package kg.alatoo.sayakat.planner.domain;

public record Lodging(Long serviceId, String name, int locationIndex, int priceKgs, boolean camp) {

    public static final String CAMP_NAME = "No lodging nearby";

    public static Lodging of(Long serviceId, String name, int locationIndex, int priceKgs) {
        return new Lodging(serviceId, name, locationIndex, priceKgs, false);
    }

    public static Lodging campAt(int locationIndex) {
        return new Lodging(null, CAMP_NAME, locationIndex, 0, true);
    }
}
