export async function fetchTypename(endpoint = "/graphql"): Promise<string> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: "{ __typename }" }),
  });
  if (!response.ok) {
    throw new Error(`GraphQL HTTP ${response.status}`);
  }
  const payload = (await response.json()) as { data?: { __typename?: string } };
  if (!payload.data?.__typename) {
    throw new Error("GraphQL response missing __typename");
  }
  return payload.data.__typename;
}
