const TODO_WITH_ISSUE = /^ TODO\(#\d+\): \S/;

export const noComments = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow comments, except a TODO that names a GitHub issue",
    },
    schema: [],
    messages: {
      noComment:
        "Comments go stale, so this repo has none. Delete this comment and make the code say it instead: rename a variable, extract a named function, or add a test. If work is left over, open a GitHub issue and write `// TODO(#<issue number>): <what is left>`.",
    },
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (comment.type === "Shebang") {
            continue;
          }
          if (comment.type === "Line" && TODO_WITH_ISSUE.test(comment.value)) {
            continue;
          }
          context.report({ loc: comment.loc, messageId: "noComment" });
        }
      },
    };
  },
};
