import { answer } from "@/lib/answer";
import { AnswerError } from "@/lib/answer-error";
import { readJson, readQuestion, RequestError } from "@/lib/request";
import { search } from "@/lib/search";

export async function POST(request: Request) {
  try {
    const question = readQuestion(await readJson(request));
    return Response.json(await answer(question, await search(question)));
  } catch (error) {
    if (error instanceof RequestError) return Response.json({ error: error.message }, { status: 400 });
    if (error instanceof AnswerError) return Response.json({ error: error.message }, { status: error.status });
    console.error(error);
    return Response.json({ error: "Something went wrong while answering. The terminal running the app has the details." }, { status: 500 });
  }
}
