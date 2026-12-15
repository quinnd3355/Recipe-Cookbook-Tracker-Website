// grab parts of page to work with
// each name matches an id in index.html
const recipeBox = document.getElementById("recipe-text");
const button = document.getElementById("calculate-button");
const errorMessage = document.getElementById("error-message");
const results = document.getElementById("results");
const recipeTitle = document.getElementById("recipe-title");
const totals = document.getElementById("totals");
const ingredientList = document.getElementById("ingredient-list");
const unmatchedMessage = document.getElementById("unmatched-message");

// runs every time button is clicked
button.addEventListener("click", async function () {
    const text = recipeBox.value.trim();

    // clear anything left from last time
    errorMessage.classList.add("hidden");
    results.classList.add("hidden");

    // Make sure something was typed
    if (text === "") {
        showError("Paste a recipe first.");
        return;
    }

    button.disabled = true;
    button.textContent = "Calculating...";

    try {
        // Send the recipe to API
        const response = await fetch("/api/parse", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: text }),
        });

        const data = await response.json();

        // if API returns an error, show it
        if (!response.ok) {
            showError(
                (data.error || "Something went wrong.") +
                (data.details ? " (" + data.details + ")" : "")
            );
        } else {
            showResults(data);
        }
    } catch (error) {
        console.error(error);
        showError("Error: " + error.message);
    }

    button.disabled = false;
    button.textContent = "Calculate Nutrition";
});

// shows a red error message
function showError(message) {
    errorMessage.textContent = message;
    errorMessage.classList.remove("hidden");
}

// fills in result section and shows it
function showResults(data) {
    recipeTitle.textContent = data.title;

    const servings = Number(document.getElementById("servings").value) || 1;
    totals.textContent =
        math.round(data.totals.calories / servings) + " calories per serving, " +
        math.round(data.totals.protein / servings) + "g protein per serving, " +
        math.round(data.totals.carbs / servings) + "g carbs per serving, " +
        math.round(data.totals.fat / servings) + "g fat per serving" +
        "(Whole recipe: " + data.totals.calories + " calories)";

    // build ingredient list
    ingredientList.innerHTML = "";
    for (const item of data.ingredients) {
        const li = document.createElement("li");
        li.textContent = item.name + " (" + item.grams + "g): " +
            item.calories + " cal, " +
            item.protein + "g protein, " +
            item.carbs + "g carbs, " +
            item.fat + "g fat" +
            " [USDA match: " + item.matchedFood + "]";
        ingredientList.appendChild(li);
    }

    // mention any ingredients that couldn't be matched
    if (data.unmatched.length > 0) {
        unmatchedMessage.textContent = "Could not match: " +
            data.unmatched.join(", ");
    } else {
        unmatchedMessage.textContent = "";
    }

    results.classList.remove("hidden");
}