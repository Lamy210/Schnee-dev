const end = Date.now() + 3000;
while (Date.now() < end) {
  // Busy loop for timeout testing; self-terminates if not killed.
}
console.log('loop-finished');
