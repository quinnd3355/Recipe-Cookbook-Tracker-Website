const GEMINI_MODEL = process.env.GEMINI_MODEL || 
"gemini-3.5-flash-lite"; // googles model name

const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

const USDA_URL = "https://api.nal.usda.gov/fdc/v1/foods/search";

// USDA nutrition IDs
const NUTRIENT_IDS = {
    calories: [1008, 2047, 2048],
    protein: [1003],
    carbs: [1005],
    fat: [1004],
};

const MAX_TEXT_LENGTH = 10000; // maximum length of text to send to Gemini API

// calls gemini, retries a couple times if google is busy
async function callGemini(prompt, apiKey) {
    const retryableStatuses = [429, 500, 503, 504];
    let lastStatus;

    for (let attempt = 1; attempt <= 3; attempt++) {
        const res = await fetch(GEMINI_URL, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": apiKey,
            },
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }]}],
                generationConfig: { responseMimeType: "application/json" },
            }),
        });

        if (res.ok) return res;

        lastStatus = res.status;
        const shouldRetry = retryableStatuses.includes(res.status) && attempt < 3;
        if (!shouldRetry) break;

        // wait 1 second, then 2 seconds, before trying again
        await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }

    throw new Error(`Gemini API request failed: ${lastStatus}`);
}

// --- Parse recipe text and extract ingredients using Gemini ---
async function parseRecipe(text, apiKey) {
    const prompt = `Extract the recipe title and ingredients from the text below. 
    Convert all ingredient quantities into estimated grams.
    Write each ingredient name the way the USDA database writes food descriptions:
    the food category first, then details, separated by commas. Examples: "Sugars, brown",
    "Beef, ground, 85% lean meat / 15% fat, raw", "Oil, vegetable", "Soup, chicken broth,
    ready-to-serve", "Wheat flour, white, all-purpose", "Garlic, raw", "Soy sauce made from
    soy and wheat (shoyu), low sodium". Never put an adjective like "light" or "dark" first.
    Never add fat percentages or symbols like % or / unless the recipe states them.
    Return ONLY valid JSON using this exact structure:
    {"title": "Recipe Name", "ingredients": 
    [{"name": "chicken breast raw", "grams": 200}]}
    If there are no ingredients, return an empty array.
    Recipe text: "${text}"`;

    const res = await callGemini(prompt, apiKey);
    const data = await res.json();

    const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) throw new Error("Gemini returned no content");

    let parsed;
    try {
        parsed = JSON.parse(raw);
    } catch {
        throw new Error("Gemini returned invalid JSON");
    }

    if (!Array.isArray(parsed.ingredients)) {
        throw new Error("No ingredients found in recipe");
    }
    
    // drop malformed entries
    parsed.ingredients = parsed.ingredients.filter(
        (i) => typeof i?.name === "string" && Number.isFinite(i.grams) && i.grams > 0
    );

    if (parsed.ingredients.length === 0) {
        throw new Error("No ingredients found in recipe");
    }

    return parsed;
}

// --- Fetch nutrition data from USDA API ---
function nutrientPer100g(food, ids) {
    for (const id of ids) {
        const found = food.foodNutrients?.find((n) => 
            n.nutrientId === id);
        if (found && Number.isFinite(found.value)) 
            return found.value;
    }
    return 0;
}

async function searchUSDA(query, apiKey) {
    const params = new URLSearchParams({
        query: query,
        api_key: apiKey,
        pageSize: "10",
        dataType: "Foundation,SR Legacy",
    });

    const res = await fetch(`${USDA_URL}?${params}`);
    if (!res.ok) throw new Error(`USDA error ${res.status}`);

    const data = await res.json();
    return data.foods || [];
}

async function lookupIngredients(item, apiKey) {
    // remove special characters
    const cleaned = item.name
        .replace(/[^a-zA-Z0-9,\s-]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    // simpler backup: just the first two comma-separated parts, e.g. "Beef, ground"
    const simple = cleaned.split(",").slice(0, 2).join(",").trim();

    let foods = [];
    let lastError = null;
    for (const query of [cleaned, simple]) {
        try {
            foods = await searchUSDA(query, apiKey);
            if (foods.length > 0) break;
        } catch (err) {
            lastError = err;
        }
    }
    if (foods.length === 0) {
        throw lastError || new Error("USDA returned no results");
    }

    // the first word is the main food (e.g. "beef", "sugars")
    // prefer a result that starts with it, then one that contains it
    const mainWord = cleaned.toLowerCase().split(/[\s,]+/)[0];
    const match =
        foods.find((f) => f.description.toLowerCase().startsWith(mainWord)) ||
        foods.find((f) => f.description.toLowerCase().includes(mainWord)) ||
        foods[0];
    
    const scale = item.grams / 100; // USDA per 100 g
    const macros = {};
    for (const [key, ids] of Object.entries(NUTRIENT_IDS)) {
        macros[key] = nutrientPer100g(match, ids) * scale;
    }

    return {
        name: item.name,
        grams: item.grams,
        matchedFood: match.description,
        ...macros,
    };
}


// --- Handler ---
export default async function handler(req, res) {
    if (req.method !== "POST") {
        return res.status(405).json({error: "Method not allowed"});
    }

    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!text) {
        return res.status(400).json({error: "Recipe text is required"});
    }

    if (text.length > MAX_TEXT_LENGTH) {
        return res.status(400).json({error: "Recipe text is too long"});
    }

    const { GEMINI_API_KEY, USDA_API_KEY } = process.env;
    if (!GEMINI_API_KEY || !USDA_API_KEY) {
        return res.status(500).json({error: "API keys are not configured"});
    }

    try {
        const recipe = await parseRecipe(text, GEMINI_API_KEY);

        // look up all ingredients in parallel
        const results = await Promise.all(
            recipe.ingredients.map((item) => 
            lookupIngredients(item, USDA_API_KEY).catch((err) => ({ failed: err.message }))
        )
    );

        const matched = [];
        const unmatched = [];
        results.forEach((result, i) => {
            if (result && !result.failed) {
                matched.push(result);
            } else {
                const reason = result?.failed ? " (" + result.failed + ")" : "";
                unmatched.push(recipe.ingredients[i].name + reason);
            }
        });

        // sum unrounded values, round once at the end
        const sum = (key) => matched.reduce((total, m) =>
            total + m[key], 0);

        const totals = {
            calories: Math.round(sum("calories")),
            protein: Math.round(sum("protein")),
            carbs: Math.round(sum("carbs")),
            fat: Math.round(sum("fat")),
        };

        const ingredients = matched.map((m) => ({
            ...m,
            calories: Math.round(m.calories),
            protein: Math.round(m.protein),
            carbs: Math.round(m.carbs),
            fat: Math.round(m.fat),
        }));

        return res.status(200).json({
            title: recipe.title || "Untitled Recipe",
            ingredients,
            totals,
            unmatched,
        });
    } catch (error) {
        console.error("Recipe processing failed:", error);
        return res.status(500).json({
            error: "Failed to process recipe",
            details: error.message,
        });
    }
}