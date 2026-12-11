# Programming philosophy

## Programming strategy in the age of AI

AI now generates high-quality code at low cost. However, the following facts make it clear that this is an age in which **strict control of dependencies**, **an architecture free of ambiguity**, and **automatic code generation by programs** are more important than ever.

### What AI and humans have in common: they behave probabilistically

- Both AI and humans behave probabilistically. Both have a certain probability of error, and it never becomes zero.
- Even code that looks high quality accumulates errors exponentially, and it will blow up somewhere.

### How AI and humans differ: a dramatic increase in cognitive capacity

- The arrival of AI has dramatically increased cognitive capacity.
- As a result, even more complex rule designs can be operated, as long as "rigor" is guaranteed.

### Conclusion: minimize entropy

What follows from the above is that the most important thing is **how small we can make the "entropy = the number of choices"** for each individual task.

We put in place rules and an architecture that give this the highest priority.

---

## Concrete tactics

The following four tactics depend on one another and reinforce one another's goals.

### 1. Fundamentalist DDD

The original purpose of DDD was to describe the user's mental model in a form a program can understand, and to keep applying it to the source code. We push this further with strict rules, architecture design, and automatic generation.

In addition, by adopting OOUI (object-oriented UI) design as the UI design philosophy, UI design can be centered on the representation of the domain-model. With the domain model running consistently from the backend all the way to the frontend UI structure, the original purpose of DDD is realized across the whole system.

### 2. Strict operation of a customized Clean Architecture / FSD

- Both architectures focus on "controlling dependencies".
- Boundaries of concern are always drawn strictly by "domain knowledge" and "infrastructure knowledge".

### 3. Generate as much code as possible automatically

- Automatically generated code has, in theory, zero entropy.
- By designing work as "a combination of automatically generated code", the entropy of the work as a whole is minimized.
- By representing the domain-model as Entity-Relation, simple CRUD / RESTful APIs can be generated almost entirely automatically.
- When an implementation requirement arises for one specific API only, you **must** stop once and consider whether it can be generalized into the generation script; as far as possible, it should become a shared specification.
- When optimizations are made later, design a setting that carves them out of the automatic generation, or implement handwritten code that wraps it, and strive to keep the places where entropy unavoidably increases to a minimum.

### 4. User-first error handling

- An error is "an event that affects the user's operation"; there is no error that need not be communicated.
- The starting point of error handling is "how to tell the user", not technical convenience.
- Make the existence of errors visible through the type system, and prevent missed handling at compile time.
- **When writing code that involves errors, always refer to the [Error handling strategy](./error-handling-strategy.md).**
