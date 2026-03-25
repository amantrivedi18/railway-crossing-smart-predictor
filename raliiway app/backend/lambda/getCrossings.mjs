const demoCrossings = [
  {
    id: "gj-bardoli-mandvi",
    name: "Bardoli - Mandvi Road Gate",
    city: "Bardoli",
    state: "Gujarat",
    zone: "Western Railway",
    route: "Bardoli to Mandvi",
    sourceType: "manual",
    status: "open"
  },
  {
    id: "mh-kalyan-shahad",
    name: "Kalyan - Shahad Level Crossing",
    city: "Kalyan",
    state: "Maharashtra",
    zone: "Central Railway",
    route: "Kalyan East connector road",
    sourceType: "sensor",
    status: "closed"
  }
];

export const handler = async (event) => {
  const params = event.queryStringParameters ?? {};
  const search = (params.search ?? "").toLowerCase();
  const state = (params.state ?? "").toLowerCase();

  const filtered = demoCrossings.filter((crossing) => {
    const matchesSearch =
      !search ||
      [crossing.name, crossing.city, crossing.route, crossing.state]
        .join(" ")
        .toLowerCase()
        .includes(search);
    const matchesState = !state || crossing.state.toLowerCase() === state;
    return matchesSearch && matchesState;
  });

  return {
    statusCode: 200,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*"
    },
    body: JSON.stringify({
      items: filtered,
      count: filtered.length
    })
  };
};
