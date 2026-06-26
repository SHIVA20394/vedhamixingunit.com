import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { selfie_base64, photo_urls } = await req.json();

    if (!selfie_base64 || !photo_urls || !Array.isArray(photo_urls)) {
      return new Response(
        JSON.stringify({ error: "selfie_base64 and photo_urls[] required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      throw new Error("LOVABLE_API_KEY not configured");
    }

    // Process in batches of 6 to avoid token limits
    const BATCH_SIZE = 6;
    const matchingIds: string[] = [];

    for (let i = 0; i < photo_urls.length; i += BATCH_SIZE) {
      const batch = photo_urls.slice(i, i + BATCH_SIZE);

      const imageContent = batch.map((p: { id: string; url: string }, idx: number) => ([
        {
          type: "text" as const,
          text: `Photo ${idx + 1} (ID: ${p.id}):`,
        },
        {
          type: "image_url" as const,
          image_url: { url: p.url },
        },
      ])).flat();

      const response = await fetch(
        "https://ai.gateway.lovable.dev/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${LOVABLE_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "google/gemini-2.5-flash",
            messages: [
              {
                role: "system",
                content: `You are a face recognition expert. You will be given a selfie photo and several gallery photos. Your task is to identify which gallery photos contain the SAME person as in the selfie. Look at facial features like face shape, eyes, nose, mouth, skin tone, and overall appearance. Return ONLY a JSON array of matching photo IDs. If no photos match, return an empty array []. Return ONLY the JSON array, nothing else.`,
              },
              {
                role: "user",
                content: [
                  { type: "text", text: "This is the selfie of the person to find:" },
                  {
                    type: "image_url",
                    image_url: { url: `data:image/jpeg;base64,${selfie_base64}` },
                  },
                  { type: "text", text: "Now check these gallery photos and return the IDs of photos containing the same person:" },
                  ...imageContent,
                ],
              },
            ],
          }),
        }
      );

      if (!response.ok) {
        if (response.status === 429) {
          return new Response(
            JSON.stringify({ error: "Rate limited, please try again later" }),
            { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        if (response.status === 402) {
          return new Response(
            JSON.stringify({ error: "AI credits exhausted" }),
            { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        const errText = await response.text();
        console.error("AI error:", response.status, errText);
        continue; // skip this batch
      }

      const data = await response.json();
      const content = data.choices?.[0]?.message?.content || "";

      // Extract JSON array from response
      try {
        const jsonMatch = content.match(/\[.*?\]/s);
        if (jsonMatch) {
          const ids = JSON.parse(jsonMatch[0]);
          matchingIds.push(...ids.filter((id: string) => typeof id === "string"));
        }
      } catch {
        console.error("Failed to parse AI response:", content);
      }
    }

    return new Response(
      JSON.stringify({ matching_ids: matchingIds }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (e) {
    console.error("face-match error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
