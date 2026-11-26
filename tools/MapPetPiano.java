import ghidra.app.decompiler.DecompInterface;
import ghidra.app.script.GhidraScript;
import ghidra.program.model.mem.MemoryBlock;
import ghidra.program.model.address.AddressSet;
import ghidra.app.cmd.disassemble.DisassembleCommand;
import java.io.RandomAccessFile;

public class MapPetPiano extends GhidraScript {
    @Override
    public void run() throws Exception {
        var args = getScriptArgs();
        if (args.length == 0 || !(args[0].equals("map") || args[0].equals("trace"))
            || (args[0].equals("map") && args.length < 2)) {
            throw new IllegalArgumentException("map IMAGE [ADDRESS...] or trace ADDRESS...");
        }
        var memory = currentProgram.getMemory();
        if (args[0].equals("map")) {
            var fileBytes = memory.getAllFileBytes().get(0);
            MemoryBlock original = memory.getBlocks()[0];
            try (var file = new RandomAccessFile(args[1], "r")) {
                if (file.readUnsignedByte() != 0xe9) throw new IllegalArgumentException("bad image magic");
                int count = file.readUnsignedByte();
                file.seek(24);
                for (int index = 0; index < count; index++) {
                    long address = Integer.toUnsignedLong(Integer.reverseBytes(file.readInt()));
                    long length = Integer.toUnsignedLong(Integer.reverseBytes(file.readInt()));
                    long offset = file.getFilePointer();
                    boolean executable = address >= 0x40080000L && address < 0x40400000L;
                    var block = memory.createInitializedBlock("segment_" + index, toAddr(address), fileBytes, offset, length, false);
                    boolean writable = address >= 0x3ff80000L && address < 0x40000000L;
                    block.setPermissions(true, writable, executable);
                    println(String.format("MAP %08x %06x %06x exec=%s", address, offset, length, executable));
                    file.seek(offset + length);
                }
            }
            memory.removeBlock(original, monitor);
            for (long offset : new long[] {0x5b9d,0x5b89,0x5b75,0x5b61,0x5b4d}) {
                var data = new byte[16];
                memory.getBytes(toAddr(0x3f400000L + offset), data);
                println(String.format("UUID %08x %s", 0x3f400000L + offset, java.util.HexFormat.of().formatHex(data)));
            }
        }
        var decompiler = new DecompInterface();
        try {
            decompiler.openProgram(currentProgram);
            for (int index = args[0].equals("map") ? 2 : 1; index < args.length; index++) {
                var entry = toAddr(Long.parseLong(args[index], 16));
                new DisassembleCommand(entry, new AddressSet(entry, entry.add(0x1800)), true).applyTo(currentProgram, monitor);
                var function = getFunctionAt(entry);
                if (function == null) function = createFunction(entry, null);
                println("FUNCTION " + entry);
                if (function == null) continue;
                var result = decompiler.decompileFunction(function, 30, monitor);
                println(result.decompileCompleted() ? result.getDecompiledFunction().getC() : result.getErrorMessage());
                var instructions = currentProgram.getListing().getInstructions(function.getBody(), true);
                while (instructions.hasNext()) {
                    var instruction = instructions.next();
                    println(instruction.getAddress() + " " + instruction);
                }
            }
        } finally {
            decompiler.dispose();
        }
    }
}
