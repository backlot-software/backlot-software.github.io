---
title: Backlot Testing Conventions
---

This document defines the testing conventions for the Backlot framework.

The goal is to keep tests predictable, maintainable and useful as documentation of Backlot behaviour.

## TL;DR

- **Test organisation:** Tests are organised by the behaviour they verify. Method-focused tests mirror the Backlot project structure, broader developer workflows belong under `UseCases/`, and tests requiring real external infrastructure belong under `Integration/`.
- **Naming conventions:** Method-focused tests use `MethodName_StateUnderTest_ExpectedBehavior`. Use-case tests follow `Given..._When..._Then...` naming and document the underlying user story. Every test method includes a short XML summary.
- **Test structure:** Use Arrange, Act, Assert (AAA) consistently, with NUnit constraint-based assertions.
- **DAMP principle:** Prioritize readability, clarity and fixture independence over avoiding duplication. Define descriptive, minimal test models and fixture-specific functionality locally by default.
- **Test environment:** Use Backlot.Testing.Defaults when a Backlot environment is required. Configure only what is needed to verify the behaviour.
- **Test coverage:** Derive meaningful test cases from the contract using techniques such as equivalence partitioning, boundary value analysis and decision tables.

For practical instructions, start with [Adding a new test].

## Adding a new test

Before adding a test:

1. Identify the behaviour or developer use case being verified.
2. Derive meaningful test cases from the expected contract.
   See [Identifying test cases](#73-identifying-test-cases).
3. Determine the appropriate test type and location.
   See [Deciding where a test belongs](#3-deciding-where-a-test-belongs).
   Prefer an existing fixture when it already covers the same behaviour.
4. Follow the [Naming conventions](#4-naming-conventions).
5. Configure the required environment using
   [Test environment setup](#5-test-environment-setup).
6. Define test models and supporting functionality according to
   [Test models and infrastructure](#test-models-and-infrastructure).
7. Implement the test using
   [Arrange, Act, Assert](#6-arrange-act-assert).

# 1\. Test organisation

Tests are organised by the behaviour they are intended to verify, not by Backlot components that execute during the test.

There are three main types of tests:

## Method-focused tests

A method-focused test verifies the contract or behaviour of one Backlot method.

The Backlot project and namespace structure is mirrored in `Backlot.Testing`. The Backlot class becomes a folder and each tested method gets its own test file.

Example:

```text
Backlot:
Backlot.Defaults/
└── Instructing/
    └── MustachExpressionEngine.cs

Tests:
Backlot.Testing/
└── Defaults/
    └── Instructing/
        └── MustachExpressionEngine/
            └── Execute.cs
```

```csharp
namespace Backlot.Testing.Defaults.Instructing.MustachExpressionEngine;

public class Execute
{
}
```

## Use-case tests

Use-case tests describe a realistic workflow or behaviour from the perspective of a Backlot user/developer. They may deliberately combine multiple public Backlot behaviours, such as role presentation, scenarios, persistence, relations or serialization.

Use-case tests live under:

```text
Backlot.Testing/
└── UseCases/
```

They are organised by capability or use case rather than by a single Backlot class.

Examples of existing areas that fit this category include complex actor handling, optional role resolution (NullAllowed) and transformations.

## Integration tests

`Integration/` is reserved for tests that intentionally depend on real external infrastructure, for example:

- SQL;
- RavenDB;
- a real filesystem;
- external services.

Using multiple Backlot components, dependency injection or in-memory repositories does not make a test an integration test.

# 2\. Project structure

```text
Backlot.Testing/
│
├── Core/
│   └── ...Backlot namespaces...
│       └── BacklotClass/
│           ├── MethodOne.cs
│           └── MethodTwo.cs
│
├── Defaults/
│   └── ...Backlot namespaces...
│       └── BacklotClass/
│           └── Method.cs
│
├── UseCases/
│   └── <Capability/Feature>/
│       ├── <GoalOne>.cs
│       ├── <GoalTwo>.cs
│       ├── Roles/
│       ├── Scenarios/
│       └── Helpers/
│
├── Shared/
│   ├── Bootstrap/
│   ├── Directors/
│   ├── Fakes/
│   └── Stubs/
│
└── Integration/
```

Namespaces follow the folder structure.

## Test models and infrastructure

Follow the [DAMP principle (Descriptive and Meaningful Phrases)](https://testing.googleblog.com/2019/12/testing-on-toilet-tests-too-dry-make.html)
when writing tests. Prioritize readability, clarity and fixture
independence over avoiding code duplication.

### Test models

- Define test models locally by default, at the bottom of the fixture in a `#region Test Models` block.
- Use descriptive names that communicate their purpose within the tested behaviour.
- Include only the properties, interfaces and behaviour required by the fixture.
- Keep relevant test inputs and values visible in the Arrange section.
- Accept duplication when it keeps fixtures independent and readable.

### Fixture-specific functionality

Keep custom Directors, scenarios, helpers, fakes and stubs specific to the tested behaviour within their owning fixture.

Use descriptive regions to organise supporting functionality where needed, for example:

- `#region Fixture Specific Scenarios`
- `#region Fixture Specific Custom Directors`
- `#region Test Helpers`

### Feature-specific shared functionality

Related use-case fixtures may share test models and supporting functionality when they represent a genuinely common requirement
of that feature. Keep these implementations within the feature directory, using descriptive subfolders such as `Roles`, `Scenarios` or `Helpers`.

Introduce fixture-local variants instead of extending shared
implementations to satisfy individual fixture requirements.

### Shared infrastructure

Reserve `Shared/` for generally reusable, fixture-independent
test infrastructure, such as environment setup, custom Directors,
fakes, repository stubs and infrastructure helpers.

Shared infrastructure must not depend on fixture-local test models
or contain feature-specific behaviour.

Only extract functionality when sharing improves clarity and
maintainability without hiding important test conditions.

### Fixture stucture example

```c#
public class ExampleFixture
{
    #region Backlot Test Environment Setup

    // Environment configuration

    #endregion

    // Test methods

    #region Fixture Specific Scenarios

    // Scenarios required by this fixture

    #endregion

    #region Fixture Specific Custom Directors

    // Directors required by test environment setup

    #endregion

    #region Test Models

    // Models required by this fixture

    #endregion
}
```

# 3\. Deciding where a test belongs

Use the following decision tree to determine where a test belongs based on its infrastructure dependencies and intended behaviour.

```mermaid
---
config:
    theme: redux-dark
---
flowchart TD
    A[Start] --> B{Requires real external infrastructure?}
    B -->|No| I{Focused on single Backlot class and method?}
    I -->|Yes| J[Place in mirrored Backlot structure]
    I -->|No| K{"Broader developer workflow (User-Story)?"}
    K -->|Yes| L[Place under UseCases]
    K -->|No| H

    B -->|Yes| C[Place under Integration]
    C --> D
    D{Focused on single Backlot class and method?}
    D -->|Yes| E[Place in mirrored structure under Integration]
    D --> |No| F{"Broader developer workflow (User-Story)?"}
    F -->|Yes| G[Place under Integration/UseCases]
    F -->|No| H[Reconsider test scope or split test]

```

# 4\. Naming Conventions

## 4.1. Method-focused test conventions

### File and fixture naming

The Backlot class is represented by a folder.

Each tested method gets its own file:

```text
Backlot.Testing/
    Loader/
    ├── GetRoleName.cs
    ├── GetRoleByName.cs
    └── TryGetRoleByName.cs
```

The file name and fixture name are the same:

```csharp
public class GetRoleName
{
}
```

### Test method naming

Use:

```text
MethodName_StateUnderTest_ExpectedBehavior
```

Examples:

```csharp
GetRoleName_InterfaceStartsWithI_ReturnsNameWithoutPrefix()
Persist_RoleWithoutWritePermission_ThrowsPermissionControlException()
Execute_TypedActor_RendersExpressionValues()
Presents_AnonymousActor_ReturnsJsonProxy()
```

Names must describe the current behaviour of the system. Avoid vague names such as `Example`, `Debugging` or names that no longer match the assertion.

## 4.2. Use-case test conventions

A use-case fixture represents one clear developer/user goal.

### User story

Document the use case at the top of the fixture using:

```text
As a [persona],
I want [goal],
So that [reason].
```

Example:

```csharp
/// <summary>
/// As a Backlot developer,
/// I want supporting roles to be optional,
/// so that a scenario can execute when a related role is not available.
/// </summary>
public class OptionalRelatedRole
{
}
```

The user story explains why the fixture exists. It should describe behaviour from the consumer's perspective rather than implementation details.

### Scenario naming (Gherkin)

Each individual test represents a scenario using **Given** / **When** / **Then**.

Use:

```text
Given<State>_When<Action>_Then<ExpectedOutcome>
```

Examples:

```csharp
GivenMissingRelatedRole_WhenScenarioWithoutNullAllowedIsPlayed_ThenArgumentExceptionIsThrown()

GivenMissingRelatedRole_WhenScenarioWithNullAllowedIsPlayed_ThenScenarioExecutes()

GivenPersistedRelatedRole_WhenScenarioIsPlayed_ThenRelatedRoleIsResolved()
```

Keep the name focused on the behaviour. If a scenario needs multiple unrelated `And` clauses to explain the expected result, consider whether it should be split into separate tests.

### Gherkin and AAA

**Given** / **When** / **Then** describes the scenario from a behavioural perspective.

**AAA** remains the code structure used to implement the test. See [Arrange, Act, Assert](#6-arrange-act-assert).

## 4.3. Test method documentation

Add a short XML `<summary>` to each test method describing the
contract or condition being verified.

This applies to method-focused, use-case and integration tests.

## 4.4. Terminology

Use the following terminology consistently:

- **Dummy:** only fills a required parameter; its behaviour is not used. A Backlot example is an unconfigured `Substitute.For<IConfigurationManager>()` passed to a test Director when configuration behaviour is irrelevant to the test.
- **Fake:** a simplified but working implementation. `MemoryPersistedRoleRepository` and `MemoryRelationRepository` are good Backlot examples: they provide real repository behaviour in memory without an external database.
- **Stub:** returns predefined values needed to drive a test.
- **Mock:** is used when the interaction with a dependency is itself part of the behaviour being verified.

Use NSubstitute when an interaction-verifying mock is appropriate. Prefer a simple concrete fake/stub when it makes the test easier to understand.

# 5\. Test Environment Setup

Use `Backlot.Testing.Defaults` when a test requires a Backlot environment. The package provides reusable initialization, default services and configurable test infrastructure.

Prefer the default setup unless the test requires custom behaviour.

```csharp
Initialize.BuildApp(builder =>
    builder.ConfigureBacklot());
```

When customization is required:

- **settings:** Provide test-specific configuration values.
- **configureContainer:** Register or override services.
- **Custom Director:** Extend `FakeDefaultDirector` for feature-specific registrations or initialization behaviour.

Configure only the services and behaviour required by the fixture
and keep runtime state isolated between tests.

Place custom Directors and supporting functionality according to the [Test models and infrastructure](#test-models-and-infrastructure) conventions.

See the `Backlot.Testing.Defaults` README for configuration examples and customization instructions.

Keep fixture-specific environment configuration at the top of
the fixture in a `#region Backlot Test Environment Setup` block.

When all tests require the same environment, use NUnit's `[SetUp]`:

```csharp
#region Backlot Test Environment Setup

[SetUp]
public void Setup()
{
    Initialize.BuildApp(builder =>
        builder.ConfigureBacklot());
}

#endregion
```

When tests require different environments, define descriptive
setup methods ending in `Setup`, such as `DefaultSetup` or
`AliasSetup`. Call the appropriate setup method in the Arrange
section of the test.

# 6\. Arrange, Act, Assert

Use simple AAA comments:

```csharp
// Arrange

// Act

// Assert
```

Do not add an empty Arrange section when no setup is required.

```csharp
[Test]
public void GetRoleName_InterfaceStartingWithI_ReturnsNameWithoutPrefix()
{
    // Act
    var result = Loader.GetRoleName(typeof(IInterfaceStartingWithI));

    // Assert
    Assert.That(result, Is.EqualTo("InterfaceStartingWithI"));
}
```

A test normally has one central Act. A broader user-story/use-case test may require multiple calls when those calls together represent one workflow.

For exception tests, Act and Assert may be combined. See [Async Tests](#72-async-tests) for an example of testing asynchronous exceptions.

## 6.1. Assertions

Use NUnit constraint syntax consistently:

```csharp
Assert.That(actual, Is.EqualTo(expected));
Assert.That(result, Is.True);
Assert.That(value, Is.Null);
Assert.That(text, Does.Contain("value"));
```

Prefer constraint-based assertions over boolean expressions:

```csharp
// Preferred
Assert.That(actual, Is.EqualTo(expected));

// Avoid
Assert.That(actual == expected);
```

Besides keeping the suite consistent, the constraint form makes the intention of the assertion explicit and produces more useful failure output. NUnit can report the expected and actual values separately, which makes a failing test easier to understand and debug.

Use `Assert.Multiple` when several assertions together verify one behaviour:

```csharp
Assert.Multiple(() =>
{
    Assert.That(result.Number1, Is.EqualTo(10));
    Assert.That(result.Number2, Is.EqualTo(9));
    Assert.That(result.Operation, Is.EqualTo("sum"));
});
```

`Assert.Multiple` should not be used to combine unrelated behaviours in one test.

# 7\. Do's and Don'ts

## 7.1. General guidelines

- Test one clear behaviour per test.
- Keep setup minimal and test data deterministic.
- Reuse `Backlot.Testing.Defaults` for Backlot environment setup instead of duplicating initialization and shared infrastructure.
- Prefer readable, independent fixtures over avoiding duplication.
- Share functionality only when it improves clarity and maintainability.
- Keep important test inputs and conditions visible.
- Do not keep debug tests, commented-out assertions or obsolete test code.
- Comments should explain why something is required, not repeat what the code already says.
- Tests should be readable as documentation of current Backlot behaviour.

## 7.2. Async tests

Async Backlot behaviour should be tested using `async Task` and `await`.

Do not use:

```csharp
.Wait();
.Result;
.GetAwaiter().GetResult();
```

Blocking an asynchronous call makes the test harder to read, can hide the original exception behind wrapper exceptions such as `AggregateException`, and can introduce blocking/deadlock behaviour that is unrelated to the contract.

Do not use manual `try/catch` with `Assert.Pass()` or `Assert.Fail()` to test expected exceptions. This adds unnecessary control flow and makes it easier for a test to pass or fail for the wrong reason.
When testing an expected exception, use NUnit's Assert.ThrowsAsync, which handles the asynchronous delegate internally.

Use `Assert.Throws<T>` for synchronous exceptions and
`Assert.ThrowsAsync<T>` for asynchronous exceptions.

The usage of `Assert.ThrowsAsync<T>` depends on the NUnit version.

**NUnit 4 and earlier:**

```csharp
// Act & Assert
var exception = Assert.ThrowsAsync<PermissionControlException>(
    async () => await repository.Persist(role));
```

**NUnit 5:**

```csharp
// Act & Assert
var exception = await Assert.ThrowsAsync<PermissionControlException>(
    async () => await repository.Persist(role));
```

Keep only the operation being verified inside the assertion delegate.

Assert exception messages or properties when they are part of
the expected contract.

## 7.3. Identifying test cases

Derive test cases from the contract and the meaningful input categories supported by the code. Consider successful outcomes, failure conditions and relevant
side effects.

Use the following techniques where appropriate:

### Equivalence partitioning

Group inputs that represent meaningfully different supported behaviours and choose representative cases from each group.

For example, actor representation can be relevant to Backlot behaviour. Backlot currently has separate role-creation strategies for representations such as:

- self roles;
- dictionaries;
- anonymous objects;
- typed objects;
- JSON/JContainer-based actors.

Only test all representations when the representation is part of the behaviour being verified. Do not repeat the complete actor matrix for every method without a reason.

### Boundary value analysis

For ranges, limits, counts or similar constraints, test meaningful boundaries rather than many arbitrary values.

### Decision tables

When behaviour depends on a combination of conditions, define the relevant combinations before implementing the tests.

This can be useful for areas such as permissions or persistence where multiple conditions influence the expected result.
