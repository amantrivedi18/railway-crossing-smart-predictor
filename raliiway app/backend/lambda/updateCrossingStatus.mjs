export const handler = async (event) => {
  const body = JSON.parse(event.body ?? "{}");

  if (!body.crossingId || !body.status) {
    return {
      statusCode: 400,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: "crossingId and status are required"
      })
    };
  }

  return {
    statusCode: 200,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*"
    },
    body: JSON.stringify({
      message: "Status update accepted",
      item: {
        crossingId: body.crossingId,
        status: body.status,
        sourceType: body.sourceType ?? "manual",
        note: body.note ?? "",
        updatedAt: new Date().toISOString()
      }
    })
  };
};
