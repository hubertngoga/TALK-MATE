const filters = document.querySelectorAll(".filter");
const cards = document.querySelectorAll(".room-card");
filters.forEach(button => button.addEventListener("click", () => {
  filters.forEach(item => item.classList.remove("active"));
  button.classList.add("active");
  const selected = button.dataset.filter;
  cards.forEach(card => card.hidden = selected !== "all" && card.dataset.level !== selected);
}));

const roomDialog = document.getElementById("roomDialog");
const signInDialog = document.getElementById("signInDialog");
document.querySelectorAll(".join-btn").forEach(button => button.addEventListener("click", () => {
  document.getElementById("dialogTitle").textContent = button.dataset.room;
  document.getElementById("feedback").textContent = "";
  roomDialog.showModal();
}));
document.getElementById("closeDialog").addEventListener("click", () => roomDialog.close());
document.getElementById("notifyBtn").addEventListener("click", () => {
  document.getElementById("feedback").textContent = "Thanks for your interest! Account sign-up will be added soon.";
});
document.getElementById("signInBtn").addEventListener("click", () => signInDialog.showModal());
document.getElementById("closeSignIn").addEventListener("click", () => signInDialog.close());

const registerForm = document.getElementById("registerForm");
registerForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const feedback = document.getElementById("registerFeedback");
  const submit = document.getElementById("registerSubmit");
  const formData = new FormData(registerForm);
  const payload = Object.fromEntries(formData.entries());
  feedback.textContent = "Creating your account...";
  submit.disabled = true;
  try {
    const response = await fetch("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Registration failed. Please try again.");
    feedback.textContent = "Your account has been created successfully. Welcome to Talk Mate!";
    registerForm.reset();
  } catch (error) {
    feedback.textContent = error.message || "Something went wrong. Please try again.";
  } finally {
    submit.disabled = false;
  }
});

const topics = [
  "If you could visit any country, where would you go and why?",
  "What is one skill you would love to learn?",
  "What does a perfect weekend look like for you?",
  "Which book, film or song would you recommend to a friend?",
  "What is something your country is famous for?",
  "Do you prefer working alone or as part of a team? Why?"
];
let topicIndex = 0;
document.getElementById("topicBtn").addEventListener("click", () => {
  topicIndex = (topicIndex + 1) % topics.length;
  document.getElementById("topicText").textContent = topics[topicIndex];
});
document.getElementById("year").textContent = new Date().getFullYear();
