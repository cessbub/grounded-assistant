import { readJson, readQuestion, RequestError } from "@/lib/request";
import { search } from "@/lib/search";

export async function POST(request: Request) {
  try {
    return Response.json({ passages: await search(readQuestion(await readJson(request))) });
  } catch (error) {
    if (error instanceof RequestError) return Response.json({ error: error.message }, { status: 400 });
    console.error(error);
    return Response.json({ error: "The search didn't run. Stop the app, then start it again with npm run dev." }, { status: 500 });
  }
}
