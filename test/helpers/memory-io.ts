export function memoryIo(input = "") {
  let stdout = "";
  let stderr = "";
  async function* stdin() {
    if (input) yield Buffer.from(input);
  }
  return {
    io: {
      stdin: stdin(),
      stdout: {
        write: (value: string) => {
          stdout += value;
          return true;
        },
      },
      stderr: {
        write: (value: string) => {
          stderr += value;
          return true;
        },
      },
    },
    stdout: () => stdout,
    stderr: () => stderr,
  };
}
