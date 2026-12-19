// ---------- Supabase setup ------------
const SUPABASE_URL = "https://vcxejdrijgxhzdawlbqy.supabase.co";
const SUPABASE_KEY = "sb_publishable_GICiQHUNS2e2N3yhudUc6Q_JxFLxOz1";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// ----------- grab parts of page (each name matches an id in recipes.html) ------------
const loginNeeded = document.getElementById("login-needed");
const listView = document.getElementById("list-view");
const listMessage = document.getElementById("list-message");
const recipeList = document.getElementById("recipe-list");

const detailView = document.getElementById("detail-view");
const detailTitle = document.getElementById("detail-title");
const detailMeta = document.getElementById("detail-meta");
const detailTotals = document.getElementById("detail-totals");
const detailIngredients = document.getElementById("detail-ingredients");
const detailText = document.getElementById("detail-text");
const deleteButton = document.getElementById("delete-button");
const detailMessage = document.getElementById("detail-message");
const renameRow = document.getElementById("rename-row");
const renameInput = document.getElementById("rename-input");
const renameButton = document.getElementById("rename-button");

// id of recipe currently open
let currentId = null;

// --------- start: make sure someone is logged in ------------
async function start() {
    const { data } = await db.auth.getSession();

    if (!data.session) {
        loginNeeded.classList.remove("hidden");
        return;
    }

    showView();
    // the page address ends in #recipe-id when a recipe is open
    // this runs whenever that part of the address changes
    window.addEventListener("hashchange", showView);
}

// decide which view to show: list or recipe
function showView() {
    const id = window.location.hash.slice(1);

    if (id) {
        showDetail(id);
    } else {
        showList();
    }
}

// ------------- list view --------------
async function showList() {
    detailView.classList.add("hidden");
    listView.classList.remove("hidden");
    listMessage.textContent = "Loading...";
    recipeList.innerHTML = "";

    const { data, error } = await db
        .from("recipes")
        .select("id, title, servings, totals, created_at")
        .order("created_at", { ascending: false });
    
    if (error) {
        console.error(error);
        listMessage.textContent = "Could not load recipes: " + error.message;
        return;
    }

    listMessage.textContent = data.length === 0 ? "No saved recipes yet." : "";

    for (const recipe of data) {
        const li = document.createElement("li");

        // the title is a link to this same page with the recipe's id after the #
        const link = document.createElement("a");
        link.href = "#" + recipe.id;
        link.textContent = recipe.title;
        li.appendChild(link);

        const perServing = Math.round(recipe.totals.calories / recipe.servings);
        const date = new Date(recipe.created_at).toLocaleDateString();
        li.appendChild(
            document.createTextNode(
                " - " + perServing + " calories per serving, saved " + date
            )
        );

        recipeList.appendChild(li);
    }
}

// ------------ detail view ------------
async function showDetail(id) {
    listView.classList.add("hidden");
    detailView.classList.remove("hidden");
    detailMessage.textContent = "";
    detailTitle.textContent = "Loading...";
    detailMeta.textContent = "";
    detailTotals.textContent = "";
    detailIngredients.textContent = "";
    detailIngredients.innerHTML = "";
    detailText.textContent = "";
    deleteButton.classList.add("hidden");
    renameRow.classList.add("hidden");
    currentId = null;

    const { data: recipe, error } = await db
        .from("recipes")
        .select("*")
        .eq("id", id)
        .maybeSingle();
    
        if (error || !recipe) {
            detailTitle.textContent = "Recipe not found";
            return;
        }

        currentId = recipe.id;
        const servings = recipe.servings;
        const totals = recipe.totals;

        detailTitle.textContent = recipe.title;
        detailMeta.textContent = servings + " servings, saved " + 
            new Date(recipe.created_at).toLocaleDateString();
        
        detailTotals.textContent =
            Math.round(totals.calories / servings) + " calories per serving, " +
            Math.round(totals.protein / servings) + "g protein, " +
            Math.round(totals.carbs / servings) + "g carbs, " +
            Math.round(totals.fat / servings) + "g fat " +
            "(Whole recipe: " + totals.calories + " calories)";
        
        for (const item of recipe.ingredients) {
            const li = document.createElement("li");
            li.textContent =
                item.name + " (" + item.grams + "g): " +
                item.calories + " cal, " +
                item.protein + "g protein, " +
                item.carbs + "g carbs, " +
                item.fat + "g fat" +
                " [USDA match: " + item.matchedFood + "]";
            detailIngredients.appendChild(li);
        }

        detailText.textContent = recipe.recipe_text;
        deleteButton.classList.remove("hidden");
        renameInput.value = recipe.title;
        renameRow.classList.remove("hidden");
}

// ---------- rename open recipe ------------
renameButton.addEventListener("click", async function () {
    if (!currentId) return;

    const newTitle = renameInput.value.trim();
    if (newTitle === "") {
        detailMessage.textContent = "The name can't be empty.";
        return;
    }

    renameButton.disabled = true;
    detailMessage.textContent = "Saving...";

    // .select() makes the database ssend back the row it changed
    // to see if the update really happened
    const { data, error } = await db
        .from("recipes")
        .update({ title: newTitle })
        .eq("id", currentId)
        .select("id");
    
    renameButton.disabled = false;

    if (error) {
        console.error(error);
        detailMessage.textContent = "Could not rename: " + error.message;
    } else if (!data || data.length === 0) {
        detailMessage.textContent =
            "Could not rename: the database did not allow the change. Check the update rule in Supabase.";
    } else {
        detailTitle.textContent = newTitle;
        detailMessage.textContent = "Name saved.";
    }
});

// ---------- delete the open recipe --------------
deleteButton.addEventListener("click", async function () {
    if (!currentId) return;
    if (!confirm("Delete this recipe? This can't be undone.")) return;

    deleteButton.disabled = true;
    const { error } = await db.from("recipes").delete().eq("id", currentId);
    deleteButton.disabled = false;

    if (error) {
        console.error(error);
        detailMessage.textContent = "Could not delet: " + error.message;
    } else {
        window.location.hash = ""; // go back to the list
    }
});

start();