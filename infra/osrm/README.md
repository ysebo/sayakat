# OSRM travel-time matrix

The planner needs real driving times, not straight-line distance: in the mountains a 40 km
straight line can be an 8-hour drive around a ridge (see [routing comparison](../../docs/evaluation/routing-comparison.md)).

## Setup

```bash
./infra/osrm/prepare.sh                    # downloads the Geofabrik extract (~75 MB) and builds the road graph
docker compose --profile osrm up -d osrm   # http://localhost:5000
```

Image: `ghcr.io/project-osrm/osrm-backend:v5.27.1` (the project no longer publishes to Docker Hub).
Preprocessing the Kyrgyzstan extract takes about two minutes and ~650 MB of RAM.
The script works from Git Bash on Windows (`MSYS_NO_PATHCONV` keeps the volume path intact).

Run the API with OSRM routing:

```bash
ROUTING_PROVIDER=osrm mvn spring-boot:run
```

On a fresh database the dev seeder builds the matrix automatically; otherwise rebuild it with
`POST /api/admin/matrix/rebuild` (admin token). The matrix (≈ 70 000 legs for 93 places and 171 lodgings,
about 15 s) is stored in table `travel_leg`; OSRM is not called while solving.

## Known limitation (mention in the thesis)

OSRM's car profile assumes speed limits from OSM tags. On gravel mountain roads
(Son-Kul, Kel-Suu, Ala-Kul approach) real speeds are much lower. The API therefore applies a
calibration factor `sayakat.routing.osrm-duration-factor` (default 1.25) to every OSRM duration.
A stronger approach for future work: per-road-class factors calibrated against real trip times
(e.g. from shared-taxi schedules).

If OSRM is not available, `sayakat.routing.provider=haversine` estimates time as
great-circle distance × detour factor ÷ average speed. It is used for synthetic experiments
and as a fallback for missing pairs.
