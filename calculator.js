// ---------- Supabase setup ------------
const SUPABASE_URL = "https://vcxejdrijgxhzdawlbqy.supabase.co";
const SUPABASE_KEY = "sb_publishable_GICiQHUNS2e2N3yhudUc6Q_JxFLxOz1";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// grab parts of page to work with
// each name matches an id in index.html
const loginSection = document.getElementById("login-section");
const appSection = document.getElementById("app-section");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const loginButton = document.getElementById("login-button");
const loginError = document.getElementById("login-error");
const logoutButton = document.getElementById("logout-button");
const userEmail = document.getElementById("user-email");

const recipeBox = document.getElementById("recipe-text");
const servingsInput = document.getElementById("servings");
const calculateButton = document.getElementById("calculate-button");
const errorMessage = document.getElementById("error-message");
const results = document.getElementById("results");
const recipeTitle = document.getElementById("recipe-title");
const totals = document.getElementById("totals");
const ingredientList = document.getElementById("ingredient-list");
const unmatchedMessage = document.getElementById("unmatched-message");
const saveButton = document.getElementById("save-button");
const saveMessage = document.getElementById("save-message");

const savedList = document.getElementById("saved-list");
const recipesEmpty = document.getElementById("recipes-empty");

// remembers latest calculated recipe so the save button can store it
let lastRecipe = null;

// ------------ login/logout
loginButton.addEventListener("click", async function () {
    loginError.classList.add("hidden");

    const { error } = await db.auth.signInWithPassword({
        email: emailInput.value.trim(),
        password: passwordInput.value,
    });

    if (error) {
        loginError.textContent = "Could not log in: " + error.message;
        loginError.classList.remove("hidden");
    }
    // on success, onAuthStateChange switches the page to the app view
});

logoutButton.addEventListener("click", async function () {
    await db.auth.signOut();
});

// runs on page load and whenever someone logs in or out
db.auth.onAuthStateChange(function (event, session) {
    if (session) {
        loginSection.classList.add("hidden");
        appSection.classList.remove("hidden");
        userEmail.textContent = session.user.email;
        passwordInput.value = "";
        // setTimeout avoids a known issue with calling the database inside the callback
        setTimeout(loadRecipes, 0);
    } else {
        appSection.classList.add("hidden");
        loginSection.classList.remove("hidden");
        results.classList.add("hidden");
        savedList.innerHTML = "";
        lastRecipe = null;
    }
});

// ------------ calculated nutrition -----------
calculateButton.addEventListener("click", async function () {
    const text = recipeBox.value.trim();
    const servings = Math.max(1, Math.floor(Number(servingsInput.value)) || 1);

    // clear anything left from last time
    errorMessage.classList.add("hidden");
    results.classList.add("hidden");
    saveMessage.textContent = "";

    // Make sure something was typed
    if (text === "") {
        showError("Paste a recipe first.");
        return;
    }

    calculateButton.disabled = true;
    calculateButton.textContent = "Calculating...";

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
            showResults(data, servings);
            lastRecipe = {
                title: data.title,
                servings: servings,
                recipe_text: text,
                ingredients: data.ingredients,
                totals: data.totals,
            };
            saveButton.disabled = false;
        }
    } catch (error) {
        console.error(error);
        showError("Error: " + error.message);
    }

    calculateButton.disabled = false;
    calculateButton.textContent = "Calculate Nutrition";
});

// shows a red error message
function showError(message) {
    errorMessage.textContent = message;
    errorMessage.classList.remove("hidden");
}

// fills in result section and shows it
function showResults(data, servings) {
    recipeTitle.textContent = data.title;

    totals.textContent =
        Math.round(data.totals.calories / servings) + " calories per serving, " +
        Math.round(data.totals.protein / servings) + "g protein, " +
        Math.round(data.totals.carbs / servings) + "g carbs, " +
        Math.round(data.totals.fat / servings) + "g fat " +
        "(Whole recipe: " + data.totals.calories + " calories)";
    
    // build ingredient list
    ingredientList.innerHTML = "";
    for (const item of data.ingredients) {
        const li = document.createElement("li");
        li.textContent =
            item.name + " (" + item.grams + "g): " +
            item.calories + " cal, " +
            item.protein + "g protein, " +
            item.carbs + "g carbs, " +
            item.fat + "g fat " +
            " [USDA match: " + item.matchedFood + "]";
        ingredientList.appendChild(li);
    }

    // mention any ingredients that couldn't be matched
    if (data.unmatched.length > 0) {
        unmatchedMessage.textContent = 
            "Not counted (no match found): " + data.unmatched.join(", ");
    } else {
        unmatchedMessage.textContent = "";
    }

    results.classList.remove("hidden");
}

// --------- save recipe ----------
saveButton.addEventListener("click", async function () {
    if (!lastRecipe) return;

    saveButton.disabled = true;
    saveMessage.textContent = "Saving...";

    // user_id is filled in automatically by database from login
    const { error } = await db.from("recipes").insert(lastRecipe);

    if (error) {
        console.error(error);
        saveMessage.textContent = "Could not save: " + error.message;
        saveButton.disabled = false;
    } else {
        saveMessage.textContent = "Saved!";
        loadRecipes();
    }
});

// -------- show saved recipes ----------
async function loadRecipes() {
    const { data, error } = await db
        .from("recipes")
        .select("id, title, servings, totals, created_at")
        .order("created_at", { ascending: false });
    
        savedList.innerHTML = "";

        if (error) {
            console.error(error);
            recipesEmpty.textContent = "Could not load recipes: " + error.message;
            recipesEmpty.classList.remove("hidden");
            return;
        }

        recipesEmpty.textContent = "No saved recipes yet.";
        recipesEmpty.classList.toggle("hidden", data.length > 0);

        for (const recipe of data) {
            const li = document.createElement("li");

            const perServing = Math.round(recipe.totals.calories / recipe.servings);
            const date = new Date(recipe.created_at).toLocaleDateString();
            li.textContent =
                recipe.title + " - " + perServing + " calories per serving (" +
                recipe.serving + " servings), saved " + date + " ";
            
            const deleteButton = document.createElement("button");
            deleteButton.textContent = "Delete";
            deleteButton.addEventListener("click", async function () {
                const { error } = await db.from("recipes").delete().eq("id", recipe.id);
                if (error) {
                    alert("Could not delete: " + error.message);
                } else {
                    loadRecipes();
                }
            });

            li.appendChild(deleteButton);
            savedList.appendChild(li);
        }
}