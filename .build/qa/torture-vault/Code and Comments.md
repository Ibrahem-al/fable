---
title: Code and Comments
---
# Code and Comments

```js
const x = "[[NotALink in code]]";
// #not-a-tag-in-code
```

~~~python
print("~~~ tilde fence")
~~~

````markdown
Outer fence with four backticks.
```
inner three-backtick fence
```
````

    indented code block [[AlsoNotALink]] #notag

Inline code masks: `[[StillNotALink]]` and `#notag` here.

%% an inline comment with [[HiddenLink]] and #hiddentag %%

%%
Multi-line comment block
[[CommentLink]] and #commenttag inside
%%

Real link after comments: [[Basics]] and real #realtag.
